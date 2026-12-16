"""Producción de facturación — solo SELECT, hora Colombia naive."""

from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, datetime
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth.roles import SQL_USUARIO_ROL_AUTORIZACIONES, SQL_USUARIO_ROL_FACTURACION
from app.services.digiturno_facturacion_conexion_service import (
    load_desconexiones_rango,
    parse_desconexiones_auditoria,
)
from app.services.siide_service import fetch_idemed_by_usernames
from app.services.audit_service import now_bogota
from app.utils.timezone import (
    day_bounds_bogota_naive_inclusive,
    ensure_bogota_naive,
    format_duration_hours_min,
    format_duration_min_sec,
    format_hms_bogota_naive,
    sec_between_nonneg,
    today_bogota,
)

_FICHA_RE = re.compile(r"(?:ficha|turno)\s+([A-Za-z0-9]+)", re.I)
_MESES_CORTO = (
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
)


def _parse_fechas(fecha_inicio: date | None, fecha_fin: date | None) -> tuple[date, date]:
    today = today_bogota()
    ini = fecha_inicio or today
    fin = fecha_fin or today
    if fin < ini:
        ini, fin = fin, ini
    return ini, fin


def _ventanilla_label(numero: Any) -> str | None:
    if numero is None:
        return None
    raw = str(numero).strip()
    if not raw:
        return None
    if raw.lower().startswith("ventanilla"):
        return raw
    return f"Ventanilla {raw}"


def _hora_slot(dt: datetime | None) -> str | None:
    n = ensure_bogota_naive(dt)
    if n is None:
        return None
    return f"{n.hour:02d}:00"


def _fecha_bogota_parts(dt: datetime | None) -> tuple[str | None, str | None]:
    n = ensure_bogota_naive(dt)
    if n is None:
        return None, None
    d = n.date()
    iso = d.strftime("%Y-%m-%d")
    texto = f"{d.day} {_MESES_CORTO[d.month - 1]} {d.year}"
    return iso, texto


def _turno_fecha_ref(turno: dict[str, Any]) -> datetime | None:
    return (
        ensure_bogota_naive(turno.get("fecha_llamado_fact"))
        or ensure_bogota_naive(turno.get("fecha_recepcion"))
        or ensure_bogota_naive(turno.get("fecha_fin_fact"))
    )


def _hora_etiqueta_12h(hour: int) -> str:
    if hour == 0:
        return "12 a. m."
    if hour < 12:
        return f"{hour} a. m."
    if hour == 12:
        return "12 p. m."
    return f"{hour - 12} p. m."


def _build_distribucion_horaria(
    llamados_horas: dict[str, int],
    fact_horas: dict[str, int],
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for h in range(24):
        slot = f"{h:02d}:00"
        llamados = int(llamados_horas.get(slot, 0))
        facturados = int(fact_horas.get(slot, 0))
        in_operativo = 6 <= h <= 22
        if not in_operativo and llamados == 0 and facturados == 0:
            continue
        out.append(
            {
                "hora": slot,
                "etiqueta": _hora_etiqueta_12h(h),
                "llamados": llamados,
                "facturados": facturados,
            }
        )
    return out


def _extract_ficha(detalles: str | None) -> str | None:
    if not detalles:
        return None
    m = _FICHA_RE.search(detalles)
    if not m:
        return None
    return m.group(1).strip()


def _atencion_seg(row: dict[str, Any]) -> int | None:
    fin = row.get("fecha_fin_fact") or row.get("hora_fin_facturacion")
    inicio = row.get("fecha_inicio_fact")
    llamado = row.get("fecha_llamado_fact")
    sec = sec_between_nonneg(fin, inicio)
    if sec is not None:
        return sec
    return sec_between_nonneg(fin, llamado)


def _es_llamado_turno(row: dict[str, Any]) -> bool:
    if row.get("fecha_llamado_fact") is not None:
        return True
    if row.get("fecha_fin_fact") is not None:
        return True
    estado = str(row.get("estado") or "").upper()
    return estado in (
        "LLAMADO_FACTURACION",
        "EN_ATENCION_FACTURACION",
        "ESPERA_MEDICO",
        "FINALIZADO",
        "NO_PRESENTADO",
    )


def _es_facturado(row: dict[str, Any]) -> bool:
    return row.get("fecha_fin_fact") is not None


def _load_usuarios_operadores(
    db: Session,
    ini: date,
    fin: date,
    sql_usuario_rol: str,
    *,
    listar_todos_rol: bool,
) -> list[dict[str, Any]]:
    if listar_todos_rol:
        sql = f"""
        SELECT u.ID AS usuario_id, u.USERNAME AS username, u.ACTIVO AS activo
        FROM LLAMADOR_USUARIOS u
        WHERE {sql_usuario_rol}
        ORDER BY u.USERNAME
        """
        rows = db.execute(text(sql)).mappings().all()
        return [dict(r) for r in rows]
    sql = f"""
    SELECT u.ID AS usuario_id, u.USERNAME AS username, u.ACTIVO AS activo
    FROM LLAMADOR_USUARIOS u
    WHERE {sql_usuario_rol}
      AND (
        u.ACTIVO = 1
        OR u.ID IN (
            SELECT DISTINCT t.FACTURADOR_ID
            FROM DIGITURNO_TURNOS t
            WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
              AND t.FACTURADOR_ID IS NOT NULL
        )
      )
    ORDER BY u.USERNAME
    """
    rows = db.execute(
        text(sql),
        {"ini": ini.strftime("%Y-%m-%d"), "fin": fin.strftime("%Y-%m-%d")},
    ).mappings().all()
    return [dict(r) for r in rows]


def _load_facturadores(db: Session, ini: date, fin: date) -> list[dict[str, Any]]:
    return _load_usuarios_operadores(
        db, ini, fin, SQL_USUARIO_ROL_FACTURACION, listar_todos_rol=False
    )


def _load_turnos(
    db: Session,
    ini: date,
    fin: date,
    sede_id: int | None,
    sala_id: int | None,
) -> list[dict[str, Any]]:
    sql = """
    SELECT
        t.ID AS turno_id,
        t.CODIGO_FICHA AS ficha,
        t.PACIENTE_NOMBRE AS paciente_nombre,
        t.PACIENTE_CEDULA AS cedula,
        t.FACTURADOR_ID AS facturador_id,
        t.ESTADO AS estado,
        t.FECHA_RECEPCION AS fecha_recepcion,
        t.FECHA_LLAMADO_FACT AS fecha_llamado_fact,
        t.FECHA_INICIO_FACT AS fecha_inicio_fact,
        t.FECHA_FIN_FACT AS fecha_fin_fact,
        t.FECHA_FINALIZACION AS fecha_finalizacion,
        t.SEDE_ID AS sede_id,
        t.SALA_ID AS sala_id,
        t.VENTANILLA_ID AS ventanilla_id,
        s.NOMBRE AS sede_nombre,
        sal.NOMBRE AS sala_nombre,
        v.NUMERO AS ventanilla_numero,
        l.LETRA AS letra,
        l.NOMBRE_EPS AS eps_nombre
    FROM DIGITURNO_TURNOS t
    INNER JOIN LLAMADOR_SEDES s ON s.ID = t.SEDE_ID
    INNER JOIN LLAMADOR_SALAS sal ON sal.ID = t.SALA_ID
    INNER JOIN DIGITURNO_LETRAS_ATENCION l ON l.ID = t.LETRA_ID
    LEFT JOIN DIGITURNO_VENTANILLAS v ON v.ID = t.VENTANILLA_ID
    WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
      AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
      AND (:sala_id IS NULL OR t.SALA_ID = :sala_id)
      AND (
        t.FACTURADOR_ID IS NOT NULL
        OR t.FECHA_LLAMADO_FACT IS NOT NULL
        OR t.FECHA_FIN_FACT IS NOT NULL
        OR t.ESTADO = 'NO_PRESENTADO'
      )
  ORDER BY t.FECHA_RECEPCION ASC, t.ID ASC
    """
    params = {
        "ini": ini.strftime("%Y-%m-%d"),
        "fin": fin.strftime("%Y-%m-%d"),
        "sede_id": sede_id,
        "sala_id": sala_id,
    }
    return [dict(r) for r in db.execute(text(sql), params).mappings().all()]


def _load_audit_llamados(
    db: Session, start_ts: datetime, end_ts: datetime, *, sql_usuario_rol: str
) -> list[dict[str, Any]]:
    sql = f"""
    SELECT a.USUARIO_ID AS usuario_id, a.ACCION AS accion, a.DETALLES AS detalles, a.FECHA AS fecha
    FROM LLAMADOR_AUDITORIA a
    INNER JOIN LLAMADOR_USUARIOS u ON u.ID = a.USUARIO_ID
    WHERE {sql_usuario_rol}
      AND a.FECHA >= :start_ts AND a.FECHA <= :end_ts
      AND (
        UPPER(a.ACCION) LIKE '%LLAMAR%'
        OR UPPER(a.ACCION) LIKE '%RELLAM%'
      )
    """
    rows = db.execute(text(sql), {"start_ts": start_ts, "end_ts": end_ts}).mappings().all()
    return [dict(r) for r in rows]


def _load_no_presentado_attribution(
    db: Session,
    ini: date,
    fin: date,
    start_ts: datetime,
    end_ts: datetime,
    *,
    sql_usuario_rol: str,
) -> dict[int, int]:
    """Atribución heurística: auditoría DIGITURNO del facturador cerca del cierre de la ficha."""
    sql = """
    SELECT t.ID AS turno_id, t.CODIGO_FICHA AS ficha, t.FECHA_FINALIZACION AS fecha_finalizacion
    FROM DIGITURNO_TURNOS t
    WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
      AND t.ESTADO = 'NO_PRESENTADO'
    """
    turnos = db.execute(
        text(sql),
        {"ini": ini.strftime("%Y-%m-%d"), "fin": fin.strftime("%Y-%m-%d")},
    ).mappings().all()
    if not turnos:
        return {}

    audit_sql = f"""
    SELECT a.USUARIO_ID AS usuario_id, a.DETALLES AS detalles, a.FECHA AS fecha
    FROM LLAMADOR_AUDITORIA a
    INNER JOIN LLAMADOR_USUARIOS u ON u.ID = a.USUARIO_ID
    WHERE {sql_usuario_rol}
      AND a.MODULO = 'DIGITURNO'
      AND a.FECHA >= :start_ts AND a.FECHA <= :end_ts
    """
    audits = db.execute(text(audit_sql), {"start_ts": start_ts, "end_ts": end_ts}).mappings().all()

    out: dict[int, int] = {}
    for t in turnos:
        ficha = str(t["ficha"] or "").strip().upper()
        fin_t = ensure_bogota_naive(t["fecha_finalizacion"])
        if not ficha or fin_t is None:
            continue
        best_uid: int | None = None
        best_delta: float | None = None
        for a in audits:
            uid = a.get("usuario_id")
            if uid is None:
                continue
            det = str(a.get("detalles") or "").upper()
            if ficha not in det:
                continue
            fecha_a = ensure_bogota_naive(a.get("fecha"))
            if fecha_a is None:
                continue
            delta = abs((fecha_a - fin_t).total_seconds())
            if best_delta is None or delta < best_delta:
                best_delta = delta
                best_uid = int(uid)
        if best_uid is not None and (best_delta is None or best_delta <= 900):
            out[int(t["turno_id"])] = best_uid
    return out


def _load_ventanilla_sede_maps(db: Session) -> tuple[dict[int, str], dict[int, str]]:
    sql = """
    SELECT v.ID AS vid, v.NUMERO AS numero, s.ID AS sid, s.NOMBRE AS sede_nombre
    FROM DIGITURNO_VENTANILLAS v
    INNER JOIN LLAMADOR_SALAS sal ON sal.ID = v.SALA_ID
    INNER JOIN LLAMADOR_SEDES s ON s.ID = sal.SEDE_ID
    """
    vent: dict[int, str] = {}
    sede: dict[int, str] = {}
    for r in db.execute(text(sql)).mappings().all():
        vid = r.get("vid")
        sid = r.get("sid")
        if vid is not None:
            vent[int(vid)] = _ventanilla_label(r.get("numero")) or str(r.get("numero") or "")
        if sid is not None:
            sede[int(sid)] = str(r.get("sede_nombre") or "")
    return vent, sede


def _desconexion_duracion_seg(item: dict[str, Any]) -> int:
    if item.get("duracion_seg") is not None:
        return max(0, int(item["duracion_seg"]))
    if item.get("en_curso") and item.get("hora_inicio"):
        hi = ensure_bogota_naive(item["hora_inicio"])
        if hi:
            return max(0, int((now_bogota() - hi).total_seconds()))
    return 0


def _avg(vals: list[int]) -> int | None:
    if not vals:
        return None
    return int(round(sum(vals) / len(vals)))


def _build_operador_produccion_rows(
    db: Session,
    ini: date,
    fin: date,
    *,
    sede_id: int | None,
    sala_id: int | None,
    usuario_id: int | None,
    sql_usuario_rol: str,
    rol_desconexion: str,
    listar_todos_usuarios_rol: bool,
    efectividad_sobre_total_llamados: bool,
) -> list[dict[str, Any]]:
    start_ts, end_ts = day_bounds_bogota_naive_inclusive(ini, fin)

    facturadores = _load_usuarios_operadores(
        db, ini, fin, sql_usuario_rol, listar_todos_rol=listar_todos_usuarios_rol
    )
    usernames = [str(f["username"]) for f in facturadores if f.get("username")]
    idemed_map = fetch_idemed_by_usernames(db, usernames) if usernames else {}

    turnos = _load_turnos(db, ini, fin, sede_id, sala_id)
    fac_ids = {int(f["usuario_id"]) for f in facturadores}
    audit_llamados = _load_audit_llamados(
        db, start_ts, end_ts, sql_usuario_rol=sql_usuario_rol
    )
    np_attr = _load_no_presentado_attribution(
        db, ini, fin, start_ts, end_ts, sql_usuario_rol=sql_usuario_rol
    )
    vent_map, sede_map = _load_ventanilla_sede_maps(db)
    _, descon_by_user = parse_desconexiones_auditoria(
        load_desconexiones_rango(db, start_ts, end_ts, rol_operador=rol_desconexion),
        vent_map,
        sede_map,
    )

    audit_by_user_ficha: dict[tuple[int, str], int] = defaultdict(int)
    audit_by_user: dict[int, int] = defaultdict(int)
    for a in audit_llamados:
        uid = a.get("usuario_id")
        if uid is None:
            continue
        uid_i = int(uid)
        if uid_i not in fac_ids:
            continue
        audit_by_user[uid_i] += 1
        ficha = _extract_ficha(a.get("detalles"))
        if ficha:
            audit_by_user_ficha[(uid_i, ficha.upper())] += 1

    by_user_turnos: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for row in turnos:
        uid = row.get("facturador_id")
        if uid is None and str(row.get("estado") or "").upper() == "NO_PRESENTADO":
            uid = np_attr.get(int(row["turno_id"]))
        if uid is None:
            continue
        if int(uid) not in fac_ids:
            continue
        by_user_turnos[int(uid)].append(row)

    facturador_rows: list[dict[str, Any]] = []

    for fac in facturadores:
        uid = int(fac["usuario_id"])
        if usuario_id is not None and uid != usuario_id:
            continue
        username = str(fac["username"] or "")
        nombre = idemed_map.get(username.upper()) or username
        user_turnos = by_user_turnos.get(uid, [])

        llamados_turnos = [t for t in user_turnos if _es_llamado_turno(t)]
        pacientes_llamados = len({int(t["turno_id"]) for t in llamados_turnos})
        audit_calls = audit_by_user.get(uid, 0)
        total_llamados = max(pacientes_llamados, audit_calls) if audit_calls else pacientes_llamados
        if total_llamados < pacientes_llamados:
            total_llamados = pacientes_llamados
        rellamados = max(0, total_llamados - pacientes_llamados)

        facturados_list = [t for t in user_turnos if _es_facturado(t)]
        facturados = len(facturados_list)
        no_presentados = sum(
            1 for t in user_turnos if str(t.get("estado") or "").upper() == "NO_PRESENTADO"
        )

        if efectividad_sobre_total_llamados:
            tasa = round((facturados / total_llamados) * 100, 1) if total_llamados else 0.0
        else:
            tasa = round((facturados / pacientes_llamados) * 100, 1) if pacientes_llamados else 0.0

        atencion_secs: list[int] = []
        espera_secs: list[int] = []
        productivo_seg = 0
        llamados_horas: dict[str, int] = defaultdict(int)
        fact_horas: dict[str, int] = defaultdict(int)
        primer: datetime | None = None
        ultimo: datetime | None = None

        turnos_detalle: list[dict[str, Any]] = []
        sedes_set: set[str] = set()
        vent_set: set[str] = set()
        ubic_agg: dict[tuple[str, int, int, int | None], dict[str, Any]] = {}

        def _touch_ubicacion(turno: dict[str, Any], fecha_iso: str) -> dict[str, Any]:
            sid = int(turno["sede_id"]) if turno.get("sede_id") is not None else 0
            salid = int(turno["sala_id"]) if turno.get("sala_id") is not None else 0
            vid_raw = turno.get("ventanilla_id")
            vid = int(vid_raw) if vid_raw is not None else None
            key = (fecha_iso, sid, salid, vid)
            if key not in ubic_agg:
                vnum = str(turno.get("ventanilla_numero") or "").strip() or None
                _, fecha_txt = _fecha_bogota_parts(_turno_fecha_ref(turno))
                ubic_agg[key] = {
                    "fecha_iso": fecha_iso,
                    "fecha": fecha_txt or fecha_iso,
                    "sede_id": sid or None,
                    "sede_nombre": str(turno.get("sede_nombre") or ""),
                    "sala_id": salid or None,
                    "sala_nombre": str(turno.get("sala_nombre") or ""),
                    "ventanilla_id": vid,
                    "ventanilla_numero": vnum,
                    "ventanilla": _ventanilla_label(turno.get("ventanilla_numero")),
                    "llamados": 0,
                    "facturados": 0,
                    "no_presentados": 0,
                    "tiempo_productivo_seg": 0,
                    "_ultimo_llamado": None,
                    "_inicio_estancia": None,
                    "_fin_estancia": None,
                }
            return ubic_agg[key]

        for t in sorted(user_turnos, key=lambda r: (ensure_bogota_naive(r.get("fecha_recepcion")) or datetime.min, r["turno_id"])):
            sedes_set.add(str(t.get("sede_nombre") or ""))
            vlab = _ventanilla_label(t.get("ventanilla_numero"))
            if vlab:
                vent_set.add(vlab)

            llamado_dt = ensure_bogota_naive(t.get("fecha_llamado_fact"))
            fecha_ref = _turno_fecha_ref(t)
            fecha_iso_row, _ = _fecha_bogota_parts(fecha_ref)
            ub: dict[str, Any] | None = None
            if fecha_iso_row:
                ub = _touch_ubicacion(t, fecha_iso_row)
                recep_dt = ensure_bogota_naive(t.get("fecha_recepcion"))
                fin_fact_dt = ensure_bogota_naive(t.get("fecha_fin_fact"))
                for act_dt in (recep_dt, llamado_dt, fin_fact_dt):
                    if act_dt is None:
                        continue
                    inicio_ub = ub.get("_inicio_estancia")
                    if inicio_ub is None or act_dt < inicio_ub:
                        ub["_inicio_estancia"] = act_dt
                    fin_ub = ub.get("_fin_estancia")
                    if fin_ub is None or act_dt > fin_ub:
                        ub["_fin_estancia"] = act_dt
                if _es_llamado_turno(t):
                    ub["llamados"] += 1
                if _es_facturado(t):
                    ub["facturados"] += 1
                if str(t.get("estado") or "").upper() == "NO_PRESENTADO":
                    ub["no_presentados"] += 1
            if llamado_dt is not None:
                if ub is not None:
                    ult_ub = ub.get("_ultimo_llamado")
                    if ult_ub is None or llamado_dt > ult_ub:
                        ub["_ultimo_llamado"] = llamado_dt
                if primer is None or llamado_dt < primer:
                    primer = llamado_dt
                if ultimo is None or llamado_dt > ultimo:
                    ultimo = llamado_dt
                slot = _hora_slot(llamado_dt)
                if slot:
                    llamados_horas[slot] += 1

            if _es_facturado(t):
                fin_dt = ensure_bogota_naive(t.get("fecha_fin_fact"))
                if fin_dt:
                    slot_f = _hora_slot(fin_dt)
                    if slot_f:
                        fact_horas[slot_f] += 1

            a_sec = _atencion_seg(t)
            if a_sec is not None:
                atencion_secs.append(a_sec)
                productivo_seg += a_sec
                if ub is not None:
                    ub["tiempo_productivo_seg"] += a_sec

            e_sec = sec_between_nonneg(t.get("fecha_llamado_fact"), t.get("fecha_recepcion"))
            if e_sec is not None:
                espera_secs.append(e_sec)

            ficha_key = str(t.get("ficha") or "").upper()
            extra_calls = audit_by_user_ficha.get((uid, ficha_key), 0)
            llamados_turno = 1 if _es_llamado_turno(t) else 0
            if llamados_turno:
                llamados_turno = max(1, extra_calls) if extra_calls > 0 else 1

            turnos_detalle.append(
                {
                    "turno_id": int(t["turno_id"]),
                    "ficha": str(t["ficha"]),
                    "paciente_nombre": t.get("paciente_nombre"),
                    "cedula": str(t.get("cedula") or ""),
                    "sede": str(t.get("sede_nombre") or ""),
                    "sala": str(t.get("sala_nombre") or ""),
                    "ventanilla": vlab,
                    "letra": str(t.get("letra") or ""),
                    "hora_recepcion": ensure_bogota_naive(t.get("fecha_recepcion")),
                    "hora_llamado": ensure_bogota_naive(t.get("fecha_llamado_fact")),
                    "hora_fin_facturacion": ensure_bogota_naive(t.get("fecha_fin_fact")),
                    "duracion_atencion_seg": a_sec,
                    "llamados_turno": llamados_turno,
                    "estado": str(t.get("estado") or ""),
                }
            )

        prom_atencion = _avg(atencion_secs)
        prom_espera = _avg(espera_secs)
        duracion_jornada = sec_between_nonneg(ultimo, primer)

        horas_activas = (duracion_jornada or 0) / 3600.0
        if horas_activas < 1 and facturados > 0:
            horas_activas = 1.0
        ritmo = round(facturados / horas_activas, 2) if horas_activas > 0 else 0.0

        distribucion = _build_distribucion_horaria(llamados_horas, fact_horas)

        def _turno_detalle_sort_key(td: dict[str, Any]) -> tuple[float, int]:
            hl = td.get("hora_llamado")
            if hl is None:
                return (0.0, int(td["turno_id"]))
            return (ensure_bogota_naive(hl).timestamp(), int(td["turno_id"]))

        turnos_detalle.sort(key=_turno_detalle_sort_key, reverse=True)

        user_descon = descon_by_user.get(uid, [])
        cantidad_descon = len(user_descon)
        tiempo_descon_seg = sum(_desconexion_duracion_seg(d) for d in user_descon)
        tiempo_efectivo: int | None = None
        if duracion_jornada is not None:
            tiempo_efectivo = max(0, int(duracion_jornada) - tiempo_descon_seg)
        descon_detalle: list[dict[str, Any]] = []
        for d in user_descon:
            hi = ensure_bogota_naive(d.get("hora_inicio"))
            fecha_iso_d, fecha_txt_d = _fecha_bogota_parts(hi)
            descon_detalle.append(
                {
                    "id": int(d["id"]),
                    "motivo": d.get("motivo"),
                    "ventanilla": str(d.get("ventanilla") or ""),
                    "sede": str(d.get("sede") or ""),
                    "fecha_iso": fecha_iso_d,
                    "fecha": fecha_txt_d,
                    "hora_inicio": hi,
                    "hora_fin": ensure_bogota_naive(d.get("hora_fin")),
                    "duracion_seg": _desconexion_duracion_seg(d),
                    "duracion_texto": format_duration_min_sec(_desconexion_duracion_seg(d)),
                    "en_curso": bool(d.get("en_curso")),
                }
            )
        descon_detalle.sort(
            key=lambda x: (
                ensure_bogota_naive(x.get("hora_inicio")) or datetime.min
            ).timestamp(),
            reverse=True,
        )

        ubicaciones_sorted = sorted(
            ubic_agg.values(),
            key=lambda u: (
                str(u.get("fecha_iso") or ""),
                -(u["_ultimo_llamado"].timestamp() if u.get("_ultimo_llamado") else 0),
            ),
            reverse=True,
        )
        ubicaciones: list[dict[str, Any]] = []
        for u in ubicaciones_sorted:
            if not (u["llamados"] or u["facturados"] or u["no_presentados"]):
                continue
            inicio_e = u.get("_inicio_estancia")
            fin_e = u.get("_fin_estancia")
            ubicaciones.append(
                {
                    "fecha_iso": u.get("fecha_iso"),
                    "fecha": u.get("fecha"),
                    "hora_inicio_estancia": format_hms_bogota_naive(inicio_e),
                    "hora_fin_estancia": format_hms_bogota_naive(fin_e),
                    "sede_id": u.get("sede_id"),
                    "sede_nombre": str(u.get("sede_nombre") or ""),
                    "sala_id": u.get("sala_id"),
                    "sala_nombre": str(u.get("sala_nombre") or ""),
                    "ventanilla_id": u.get("ventanilla_id"),
                    "ventanilla_numero": u.get("ventanilla_numero"),
                    "ventanilla": u.get("ventanilla"),
                    "llamados": int(u["llamados"]),
                    "facturados": int(u["facturados"]),
                    "no_presentados": int(u["no_presentados"]),
                    "tiempo_productivo_seg": int(u["tiempo_productivo_seg"]),
                }
            )
        ubicacion_principal = ubicaciones[0] if ubicaciones else None

        tiene_actividad = (
            pacientes_llamados > 0 or facturados > 0 or no_presentados > 0 or cantidad_descon > 0
        )

        facturador_rows.append(
            {
                "usuario_id": uid,
                "username": username,
                "nombre_completo": nombre,
                "activo": int(fac.get("activo") or 0) == 1,
                "sedes_operadas": sorted(x for x in sedes_set if x),
                "ventanillas_operadas": sorted(vent_set),
                "ubicacion_principal": ubicacion_principal,
                "ubicaciones": ubicaciones,
                "pacientes_llamados": pacientes_llamados,
                "total_llamados": total_llamados,
                "rellamados": rellamados,
                "facturados": facturados,
                "no_presentados": no_presentados,
                "tasa_efectividad_pct": tasa,
                "tiempo_promedio_atencion_seg": prom_atencion,
                "tiempo_promedio_atencion_texto": format_duration_min_sec(prom_atencion),
                "tiempo_total_productivo_seg": productivo_seg,
                "tiempo_total_productivo_texto": format_duration_hours_min(productivo_seg) or "0 seg",
                "tiempo_promedio_espera_seg": prom_espera,
                "tiempo_promedio_espera_texto": format_duration_min_sec(prom_espera),
                "primer_llamado": format_hms_bogota_naive(primer),
                "ultimo_llamado": format_hms_bogota_naive(ultimo),
                "duracion_jornada_seg": duracion_jornada,
                "ritmo_pacientes_hora": ritmo,
                "cantidad_desconexiones": cantidad_descon,
                "tiempo_total_desconexion_seg": tiempo_descon_seg,
                "tiempo_total_desconexion_texto": format_duration_hours_min(tiempo_descon_seg)
                or format_duration_min_sec(tiempo_descon_seg)
                or "0 seg",
                "tiempo_efectivo_operacion_seg": tiempo_efectivo,
                "tiempo_efectivo_operacion_texto": format_duration_hours_min(tiempo_efectivo)
                if tiempo_efectivo is not None
                else None,
                "distribucion_horaria": distribucion,
                "turnos_detalle": turnos_detalle,
                "desconexiones_detalle": descon_detalle,
                "_tiene_actividad": tiene_actividad,
            }
        )

    return facturador_rows


def produccion_operadores_autorizaciones(
    db: Session,
    fecha_inicio: date | None,
    fecha_fin: date | None,
    usuario_id: int | None = None,
) -> list[dict[str, Any]]:
    """Detalle por usuario AUTORIZACIONES (misma estructura que producción facturación)."""
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    return _build_operador_produccion_rows(
        db,
        ini,
        fin,
        sede_id=None,
        sala_id=None,
        usuario_id=usuario_id,
        sql_usuario_rol=SQL_USUARIO_ROL_AUTORIZACIONES,
        rol_desconexion="AUTORIZACIONES",
        listar_todos_usuarios_rol=True,
        efectividad_sobre_total_llamados=True,
    )


def produccion_facturacion(
    db: Session,
    fecha_inicio: date | None,
    fecha_fin: date | None,
    sede_id: int | None = None,
    sala_id: int | None = None,
    facturador_id: int | None = None,
) -> dict[str, Any]:
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    facturador_rows = _build_operador_produccion_rows(
        db,
        ini,
        fin,
        sede_id=sede_id,
        sala_id=sala_id,
        usuario_id=facturador_id,
        sql_usuario_rol=SQL_USUARIO_ROL_FACTURACION,
        rol_desconexion="FACTURACION",
        listar_todos_usuarios_rol=False,
        efectividad_sobre_total_llamados=False,
    )

    facturadores_con_actividad = sum(1 for r in facturador_rows if r.pop("_tiene_actividad", False))

    global_atencion: list[int] = []
    for r in facturador_rows:
        if r["tiempo_promedio_atencion_seg"] is not None and r["pacientes_llamados"] > 0:
            global_atencion.extend([r["tiempo_promedio_atencion_seg"]] * r["pacientes_llamados"])

    kpis = {
        "total_facturadores": len(facturador_rows),
        "facturadores_activos": facturadores_con_actividad,
        "total_llamados_global": sum(r["total_llamados"] for r in facturador_rows),
        "total_rellamados_global": sum(r["rellamados"] for r in facturador_rows),
        "total_facturados_global": sum(r["facturados"] for r in facturador_rows),
        "total_no_presentados_global": sum(r["no_presentados"] for r in facturador_rows),
        "promedio_atencion_global_seg": _avg(global_atencion),
        "ritmo_promedio_global": round(
            (
                sum(r["ritmo_pacientes_hora"] for r in facturador_rows if r["facturados"] > 0)
                / max(1, sum(1 for r in facturador_rows if r["facturados"] > 0))
            ),
            2,
        ),
        "total_desconexiones_global": sum(r["cantidad_desconexiones"] for r in facturador_rows),
        "tiempo_total_desconexion_global_seg": sum(
            r["tiempo_total_desconexion_seg"] for r in facturador_rows
        ),
    }

    return {
        "fecha_inicio": ini,
        "fecha_fin": fin,
        "timezone": "America/Bogota",
        "kpis": kpis,
        "facturadores": facturador_rows,
    }