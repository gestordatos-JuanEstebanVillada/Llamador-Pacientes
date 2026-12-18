"""Trazabilidad Digiturno (solo SELECT)."""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import date
from math import ceil
from typing import Any

logger = logging.getLogger(__name__)

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.digiturno_paciente_nombre_resolver import (
    normalizar_texto_busqueda,
    persistir_nombres_en_turnos,
    resolver_nombres_pacientes_oracle,
    sincronizar_nombres_faltantes_en_rango,
)
from app.services.siide_service import fetch_idemed_by_usernames


def _sec_between(end: str, start: str) -> str:
    diff = f"({end} - {start})"
    return f"""(
        EXTRACT(DAY FROM {diff}) * 86400
        + EXTRACT(HOUR FROM {diff}) * 3600
        + EXTRACT(MINUTE FROM {diff}) * 60
        + FLOOR(EXTRACT(SECOND FROM {diff}))
    )"""


_BASE_CTE = f"""
WITH trace AS (
    SELECT
        t.ID AS turno_id,
        t.CODIGO_FICHA AS ficha,
        t.PACIENTE_NOMBRE AS paciente_nombre,
        t.PACIENTE_CEDULA AS cedula,
        t.SEDE_ID AS sede_id,
        s.NOMBRE AS sede_nombre,
        t.SALA_ID AS sala_id,
        t.FECHA_OPERACION AS fecha_operacion,
        t.FECHA_RECEPCION AS hora_recepcion,
        t.FECHA_LLAMADO_FACT AS hora_facturacion,
        t.FECHA_INICIO_FACT AS hora_inicio_facturacion,
        t.FECHA_FIN_FACT AS hora_fin_facturacion,
        t.FECHA_FINALIZACION AS hora_fin_atencion_turno,
        COALESCE(ll.FECHA_FINALIZACION, t.FECHA_FINALIZACION) AS hora_fin_atencion,
        t.FECHA_LLAMADO_MEDICO AS ts_llamado_turno_bogota,
        t.LLAMADA_MEDICA_ID AS llamada_medica_id,
        ll.FECHA_LLAMADA AS ts_llamado_llamada_utc,
        ll.FECHA_FINALIZACION AS ts_fin_llamada_utc,
        CAST(NULL AS TIMESTAMP) AS hora_llamado_medico,
        sal.NOMBRE AS sala_nombre,
        let.LETRA AS letra,
        let.NOMBRE_EPS AS eps_nombre,
        COALESCE(NULLIF(TRIM(t.PRIORIDAD_ETIQUETA), ''), pri.NOMBRE) AS prioridad_nombre,
        NVL(t.TIENE_TIEMPO_LIMITE, 0) AS tiene_tiempo_limite,
        v.NUMERO AS ventanilla_numero,
        ur.USERNAME AS recepcionista_usuario,
        uf.USERNAME AS facturador_usuario,
        UPPER(TRIM(uf.ROL)) AS facturador_rol,
        con.NUMERO AS consultorio_numero,
        t.ESTADO AS turno_estado,
        COALESCE(t.MEDICO_ID, ll.MEDICO_ID) AS medico_id,
        m.NOMBRE AS medico_nombre,
        'PENDIENTE_MEDICO' AS estado_trazabilidad,
        CAST(NULL AS NUMBER) AS demora_recepcion_facturacion_seg,
        CAST(NULL AS NUMBER) AS demora_facturacion_medico_seg,
        CAST(NULL AS NUMBER) AS tiempo_total_seg,
        CAST(NULL AS NUMBER) AS tiempo_atencion_facturacion_seg,
        CAST(NULL AS NUMBER) AS tiempo_total_ciclo_seg
    FROM DIGITURNO_TURNOS t
    INNER JOIN LLAMADOR_SEDES s ON s.ID = t.SEDE_ID
    INNER JOIN LLAMADOR_SALAS sal ON sal.ID = t.SALA_ID
    INNER JOIN DIGITURNO_LETRAS_ATENCION let ON let.ID = t.LETRA_ID
    INNER JOIN DIGITURNO_PRIORIDADES pri ON pri.ID = t.PRIORIDAD_ID
    LEFT JOIN DIGITURNO_VENTANILLAS v ON v.ID = t.VENTANILLA_ID
    LEFT JOIN LLAMADOR_USUARIOS ur ON ur.ID = t.RECEPCIONISTA_ID
    LEFT JOIN LLAMADOR_USUARIOS uf ON uf.ID = t.FACTURADOR_ID
    LEFT JOIN LLAMADOR_LLAMADAS ll ON ll.ID = t.LLAMADA_MEDICA_ID
    LEFT JOIN LLAMADOR_CONSULTORIOS con ON con.ID = ll.CONSULTORIO_ID
    LEFT JOIN LLAMADOR_MEDICOS m
        ON m.ID = COALESCE(t.MEDICO_ID, ll.MEDICO_ID)
    WHERE t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
      AND (:sede_id IS NULL OR t.SEDE_ID = :sede_id)
)
"""


def _params(
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
) -> dict[str, Any]:
    return {
        "ini": fecha_inicio.strftime("%Y-%m-%d"),
        "fin": fecha_fin.strftime("%Y-%m-%d"),
        "sede_id": sede_id,
    }


def _f(v: Any) -> float | None:
    if v is None:
        return None
    return float(v)


def _i(v: Any) -> int | None:
    if v is None:
        return None
    return int(v)


def _ventanilla_label(numero: Any) -> str | None:
    if numero is None:
        return None
    raw = str(numero).strip()
    if not raw:
        return None
    low = raw.lower()
    if low.startswith("ventanilla"):
        return raw
    return f"Ventanilla {raw}"


def _display_name_for_username(username: str | None, idemed_map: dict[str, str]) -> str | None:
    if not username or not str(username).strip():
        return None
    key = str(username).strip().upper()
    return idemed_map.get(key) or str(username).strip()


def _paciente_row_from_db(r: Any, idemed_map: dict[str, str]) -> dict[str, Any]:
    rec_user = r.get("recepcionista_usuario")
    fac_user = r.get("facturador_usuario")
    return {
        "turno_id": int(r["turno_id"]),
        "ficha": str(r["ficha"]),
        "paciente_nombre": r.get("paciente_nombre"),
        "cedula": str(r.get("cedula") or ""),
        "sede_nombre": str(r.get("sede_nombre") or ""),
        "sala_nombre": str(r.get("sala_nombre") or ""),
        "letra": str(r.get("letra") or ""),
        "eps_nombre": str(r.get("eps_nombre") or ""),
        "prioridad_nombre": str(r.get("prioridad_nombre") or ""),
        "ventanilla_nombre": _ventanilla_label(r.get("ventanilla_numero")),
        "recepcionista_usuario": rec_user,
        "recepcionista_nombre": _display_name_for_username(
            str(rec_user) if rec_user else None, idemed_map
        ),
        "facturador_usuario": fac_user,
        "facturador_rol": (str(r.get("facturador_rol")).strip() if r.get("facturador_rol") else None),
        "rol_atencion": r.get("rol_atencion"),
        "flujo_rol": r.get("flujo_rol"),
        "facturador_nombre": _display_name_for_username(
            str(fac_user) if fac_user else None, idemed_map
        ),
        "consultorio_nombre": (
            str(r.get("consultorio_numero")).strip()
            if r.get("consultorio_numero")
            else None
        ),
        "hora_recepcion": r.get("hora_recepcion"),
        "hora_facturacion": r.get("hora_facturacion"),
        "hora_inicio_facturacion": r.get("hora_inicio_facturacion"),
        "hora_fin_facturacion": r.get("hora_fin_facturacion"),
        "hora_llamado_medico": r.get("hora_llamado_medico"),
        "hora_fin_atencion": r.get("hora_fin_atencion"),
        "demora_recepcion_facturacion_seg": _i(r.get("demora_recepcion_facturacion_seg")),
        "tiempo_atencion_facturacion_seg": _i(r.get("tiempo_atencion_facturacion_seg")),
        "demora_facturacion_medico_seg": _i(r.get("demora_facturacion_medico_seg")),
        "tiempo_total_seg": _i(r.get("tiempo_total_seg")),
        "tiempo_total_ciclo_seg": _i(r.get("tiempo_total_ciclo_seg")),
        "medico_id": _i(r.get("medico_id")),
        "medico_nombre": r.get("medico_nombre"),
        "estado_trazabilidad": str(r.get("estado_trazabilidad") or ""),
        "origen_atencion": None,
        "citest": None,
        "cithor_texto": None,
        "citdur_texto": None,
        "aviso_blindaje": None,
    }


def _avg_optional(nums: list[Any]) -> float | None:
    vals = [float(n) for n in nums if n is not None]
    return float(sum(vals) / len(vals)) if vals else None


def _resumen_desde_filas(
    db: Session,
    rows: list[dict[str, Any]],
    *,
    fecha_inicio: date,
    fecha_fin: date,
) -> dict[str, Any]:
    total_fichas = len(rows)
    from app.services.digiturno_trazabilidad_times import ESTADO_ATENDIDO_MEDICO

    atendidos_medico = [r for r in rows if r.get("estado_trazabilidad") == ESTADO_ATENDIDO_MEDICO]
    total_medico = len(atendidos_medico)

    por_dia_acc: dict[Any, list[dict[str, Any]]] = defaultdict(list)
    for r in rows:
        por_dia_acc[r.get("fecha_operacion")].append(r)

    por_dia = []
    for fecha in sorted(por_dia_acc.keys(), key=lambda x: str(x or "")):
        grp = por_dia_acc[fecha]
        grp_at = [r for r in grp if r.get("estado_trazabilidad") == ESTADO_ATENDIDO_MEDICO]
        por_dia.append(
            {
                "fecha": fecha,
                "pacientes": len(grp),
                "promedio_recepcion_facturacion_seg": _avg_optional(
                    [r.get("demora_recepcion_facturacion_seg") for r in grp]
                ),
                "promedio_facturacion_medico_seg": _avg_optional(
                    [r.get("demora_facturacion_medico_seg") for r in grp_at]
                ),
                "promedio_total_seg": _avg_optional([r.get("tiempo_total_seg") for r in grp_at]),
            }
        )

    med_groups: dict[tuple[int | None, str], list[dict[str, Any]]] = defaultdict(list)
    for r in atendidos_medico:
        if r.get("medico_id") is None:
            continue
        mid = int(r["medico_id"])
        nom = str(r.get("medico_nombre") or "Sin médico")
        med_groups[(mid, nom)].append(r)

    med_rows = []
    for (mid, nom), grp in med_groups.items():
        esperas = [r.get("demora_facturacion_medico_seg") for r in grp]
        ev = [float(e) for e in esperas if e is not None]
        med_rows.append(
            {
                "medico_id": mid,
                "medico_nombre": nom,
                "sede_nombre": grp[0].get("sede_nombre"),
                "pacientes_llamados": len(grp),
                "prom_espera": _avg_optional(esperas),
                "min_espera": min(ev) if ev else None,
                "max_espera": max(ev) if ev else None,
            }
        )
    med_rows.sort(
        key=lambda x: (
            -(x["prom_espera"] if x["prom_espera"] is not None else -1),
            -int(x["pacientes_llamados"]),
        )
    )
    medico_ids = [int(r["medico_id"]) for r in med_rows if r.get("medico_id")]
    username_by_medico: dict[int, str] = {}
    if medico_ids:
        placeholders = ",".join(str(i) for i in medico_ids)
        for u in db.execute(
            text(
                f"SELECT MEDICO_ID, USERNAME FROM LLAMADOR_USUARIOS "
                f"WHERE MEDICO_ID IN ({placeholders}) AND ACTIVO = 1"
            )
        ).mappings().all():
            mid = u.get("medico_id")
            if mid and int(mid) not in username_by_medico:
                username_by_medico[int(mid)] = str(u["username"])

    idemed_map: dict[str, str] = {}
    if username_by_medico:
        try:
            idemed_map = fetch_idemed_by_usernames(db, list(username_by_medico.values()))
        except Exception:
            logger.warning("fetch_idemed resumen", exc_info=True)
            idemed_map = {}

    por_medico = []
    for r in med_rows:
        mid = int(r["medico_id"]) if r.get("medico_id") else None
        uname = username_by_medico.get(mid) if mid else None
        por_medico.append(
            {
                "medico_id": mid,
                "medico_nombre": str(r.get("medico_nombre") or "Sin médico"),
                "usuario_username": uname,
                "idemed": idemed_map.get(uname.upper()) if uname else None,
                "sede_nombre": r.get("sede_nombre"),
                "pacientes_llamados": int(r.get("pacientes_llamados") or 0),
                "promedio_espera_fact_medico_seg": _f(r.get("prom_espera")),
                "min_espera_fact_medico_seg": _f(r.get("min_espera")),
                "max_espera_fact_medico_seg": _f(r.get("max_espera")),
            }
        )

    return {
        "fecha_inicio": fecha_inicio,
        "fecha_fin": fecha_fin,
        "kpis": {
            "total_fichas_emitidas": total_fichas,
            "total_llamados_medico": total_medico,
            "promedio_recepcion_facturacion_seg": _avg_optional(
                [r.get("demora_recepcion_facturacion_seg") for r in rows]
            ),
            "promedio_facturacion_medico_seg": _avg_optional(
                [r.get("demora_facturacion_medico_seg") for r in atendidos_medico]
            ),
            "promedio_total_seg": _avg_optional(
                [r.get("tiempo_total_seg") for r in atendidos_medico]
            ),
        },
        "por_dia": por_dia,
        "por_medico": por_medico,
    }


def trazabilidad_resumen(
    db: Session,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
    *,
    force_refresh: bool = False,
) -> dict[str, Any]:
    from app.services.digiturno_trazabilidad_cache import obtener_trazabilidad_base

    entry = obtener_trazabilidad_base(
        db,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
        sede_id=sede_id,
        force_refresh=force_refresh,
    )
    return _resumen_desde_filas(
        db,
        entry.raw_rows,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
    )


def _nombre_falta(val: Any) -> bool:
    if val is None:
        return True
    s = str(val).strip()
    return not s or s.lower() == "sin nombre registrado"


def _enriquecer_nombres_filas(db: Session, rows: list[Any]) -> list[Any]:
    pares: list[tuple[int, str]] = []
    for r in rows:
        if _nombre_falta(r.get("paciente_nombre")):
            ced = str(r.get("cedula") or "").strip()
            if ced:
                pares.append((int(r["turno_id"]), ced))
    if not pares:
        return rows
    nombres: dict[str, str] = {}
    try:
        nombres = resolver_nombres_pacientes_oracle(
            db,
            [c for _, c in pares],
            omitir_fallback_individual=True,
        )
        if nombres:
            persistir_nombres_en_turnos(db, turno_ids_por_cedula=pares, nombres=nombres)
    except Exception:
        logger.warning("enriquecer_nombres_filas oracle/persist", exc_info=True)
        try:
            db.rollback()
        except Exception:
            pass
    out: list[Any] = []
    for r in rows:
        row = dict(r)
        if _nombre_falta(row.get("paciente_nombre")):
            ced_limpia = str(row.get("cedula") or "").replace(" ", "").strip()
            nom = nombres.get(ced_limpia)
            if nom:
                row["paciente_nombre"] = nom
        out.append(row)
    return out


def _estado_y_medico_sql(estado: str) -> tuple[str, str]:
    estado_filter = ""
    if estado == "ATENDIDO_MEDICO":
        estado_filter = (
            "AND estado_trazabilidad IN ('ATENDIDO_MEDICO', 'ATENDIDO_AUTORIZACIONES')"
        )
    elif estado == "PENDIENTE_MEDICO":
        estado_filter = "AND estado_trazabilidad = 'PENDIENTE_MEDICO'"
    medico_filter = "AND (:medico_id IS NULL OR medico_id = :medico_id)"
    return estado_filter, medico_filter


def _rows_to_paciente_data(db: Session, rows: list[Any]) -> list[dict[str, Any]]:
    if not rows:
        return []
    try:
        rows = _enriquecer_nombres_filas(db, list(rows))
    except Exception:
        logger.warning("_rows_to_paciente_data enriquecer", exc_info=True)
        try:
            db.rollback()
        except Exception:
            pass
    usernames: set[str] = set()
    for r in rows:
        for key in ("recepcionista_usuario", "facturador_usuario"):
            u = r.get(key)
            if u and str(u).strip():
                usernames.add(str(u).strip())
    try:
        idemed_map = fetch_idemed_by_usernames(db, list(usernames)) if usernames else {}
    except Exception:
        logger.warning("fetch_idemed_by_usernames trazabilidad", exc_info=True)
        idemed_map = {}
    out: list[dict[str, Any]] = []
    for r in rows:
        try:
            out.append(_paciente_row_from_db(r, idemed_map))
        except Exception:
            logger.warning("paciente_row_from_db", exc_info=True)
    return out


def _filtrar_pacientes_en_memoria(
    data: list[dict[str, Any]],
    *,
    medico_id: int | None,
    estado: str,
    search: str | None,
) -> list[dict[str, Any]]:
    out = data
    if medico_id is not None:
        out = [p for p in out if p.get("medico_id") == medico_id]
    if estado == "ATENDIDO_MEDICO":
        out = [
            p
            for p in out
            if p.get("estado_trazabilidad")
            in ("ATENDIDO_MEDICO", "ATENDIDO_AUTORIZACIONES")
        ]
    elif estado == "PENDIENTE_MEDICO":
        out = [p for p in out if p.get("estado_trazabilidad") == "PENDIENTE_MEDICO"]

    term = (search or "").strip()
    if not term:
        return out

    term_u = term.upper()
    term_norm = normalizar_texto_busqueda(term)
    compact = term_u.replace(" ", "")
    filtered: list[dict[str, Any]] = []
    for p in out:
        ficha = str(p.get("ficha") or "")
        nombre = str(p.get("paciente_nombre") or "")
        cedula = str(p.get("cedula") or "")
        if (
            term_u in ficha.upper()
            or compact in ficha.upper().replace(" ", "")
            or term_u in nombre.upper()
            or term_norm in normalizar_texto_busqueda(nombre)
            or term_u in cedula.upper()
            or compact in cedula.replace(" ", "")
        ):
            filtered.append(p)
    return filtered


def trazabilidad_pacientes_por_cedula(
    db: Session,
    *,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
    medico_id: int | None,
    estado: str,
    cedula: str,
    force_refresh: bool = False,
) -> list[dict[str, Any]]:
    ced_norm = str(cedula or "").replace(" ", "").strip()
    if not ced_norm:
        return []

    from app.services.digiturno_trazabilidad_cache import obtener_trazabilidad_base

    entry = obtener_trazabilidad_base(
        db,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
        sede_id=sede_id,
        force_refresh=force_refresh,
    )
    from app.services.digiturno_trazabilidad_pacientes_blindaje import (
        aplicar_blindaje_trazabilidad_pacientes,
    )

    pacientes_blindados = aplicar_blindaje_trazabilidad_pacientes(
        db,
        entry.pacientes,
        entry.raw_rows,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
        sede_id=sede_id,
    )
    same = [
        p
        for p in pacientes_blindados
        if str(p.get("cedula") or "").replace(" ", "").strip() == ced_norm
    ]
    filtered = _filtrar_pacientes_en_memoria(
        same,
        medico_id=medico_id,
        estado=estado,
        search=None,
    )
    return filtered[:80]


def trazabilidad_pacientes(
    db: Session,
    *,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
    medico_id: int | None,
    estado: str,
    search: str | None,
    page: int,
    page_size: int,
    sincronizar_nombres: bool = False,
    force_refresh: bool = False,
    lista_completa: bool = False,
) -> dict[str, Any]:
    if sincronizar_nombres or force_refresh:
        sincronizar_nombres_faltantes_en_rango(
            db,
            fecha_inicio=fecha_inicio,
            fecha_fin=fecha_fin,
            sede_id=sede_id,
        )

    from app.services.digiturno_trazabilidad_cache import (
        invalidate_trazabilidad_cache,
        obtener_trazabilidad_base,
    )

    if sincronizar_nombres:
        invalidate_trazabilidad_cache(fecha_inicio, fecha_fin, sede_id)

    entry = obtener_trazabilidad_base(
        db,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
        sede_id=sede_id,
        force_refresh=force_refresh or sincronizar_nombres,
    )
    from app.services.digiturno_trazabilidad_pacientes_blindaje import (
        aplicar_blindaje_trazabilidad_pacientes,
    )

    pacientes_blindados = aplicar_blindaje_trazabilidad_pacientes(
        db,
        entry.pacientes,
        entry.raw_rows,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
        sede_id=sede_id,
    )
    data = _filtrar_pacientes_en_memoria(
        pacientes_blindados,
        medico_id=medico_id,
        estado=estado,
        search=search,
    )
    total = len(data)

    if lista_completa:
        return {
            "page": 1,
            "page_size": max(total, 1),
            "total_records": total,
            "total_pages": 1,
            "data": data,
        }

    total_pages = max(1, ceil(total / page_size) if page_size else 1)
    safe_page = min(max(1, page), total_pages)
    offset = (safe_page - 1) * page_size
    page_data = data[offset : offset + page_size]
    return {
        "page": safe_page,
        "page_size": page_size,
        "total_records": total,
        "total_pages": total_pages,
        "data": page_data,
    }