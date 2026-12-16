"""Producción Autorizaciones — SELECT turnos + DML config interna DIGITURNO_PROD_AUT_CONFIG."""

from __future__ import annotations

from calendar import monthrange
from collections import defaultdict
from collections.abc import Mapping
from datetime import date, datetime
from typing import Any

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.auth.roles import SQL_USUARIO_ROL_AUTORIZACIONES
from app.models.entities import DigiturnoLetraAtencion, DigiturnoPrioridad, Usuario
from app.services.digiturno_produccion_facturacion_service import (
    _atencion_seg,
    _parse_fechas,
    _ventanilla_label,
    produccion_operadores_autorizaciones,
)
from app.services.siide_service import fetch_idemed_by_usernames
from app.utils.timezone import ensure_bogota_naive, sec_between_nonneg, today_bogota

_RANGOS_TIEMPO = [
    ("0-10 min", "0_10"),
    ("10-15 min", "10_15"),
    ("15-20 min", "15_20"),
    ("20-30 min", "20_30"),
    ("30-40 min", "30_40"),
    ("40-60 min", "40_60"),
    ("Entre 1-2 horas", "60_120"),
    ("Más de 2 horas", "gt_120"),
    ("No hay Datos", "sin_datos"),
]

_MESES_ES = (
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
)

def _row_dict(row: Any) -> dict[str, Any]:
    """Claves en minúsculas — compatible Oracle / SQLite / PostgreSQL en SQLAlchemy 2.x."""
    if row is None:
        return {}
    if isinstance(row, Mapping):
        return {str(k).lower(): v for k, v in row.items()}
    if hasattr(row, "_mapping"):
        return {str(k).lower(): v for k, v in row._mapping.items()}
    if isinstance(row, dict):
        return {str(k).lower(): v for k, v in row.items()}
    return {}


def _rows_as_dicts(rows: Any) -> list[dict[str, Any]]:
    return [_row_dict(r) for r in rows]


def _pick(d: dict[str, Any], *keys: str, default: Any = None) -> Any:
    """Primer valor presente (claves insensibles a mayúsculas; aliases Oracle)."""
    for k in keys:
        kl = str(k).lower()
        if kl in d:
            val = d[kl]
            if val is not None:
                return val
    return default


def _normalize_autorizador_row(d: dict[str, Any]) -> dict[str, Any] | None:
    uid = _pick(d, "usuario_id", "id")
    if uid is None:
        return None
    return {
        "usuario_id": int(uid),
        "username": str(_pick(d, "username") or ""),
        "activo": _pick(d, "activo"),
    }


def _normalize_turno_aut_row(d: dict[str, Any]) -> dict[str, Any]:
    """Unifica aliases SQL (p. ej. Oracle puede devolver `id` en lugar de `turno_id`)."""
    out = dict(d)
    mappings = (
        ("turno_id", ("turno_id", "id")),
        ("facturador_id", ("facturador_id",)),
        ("letra_id", ("letra_id",)),
        ("prioridad_id", ("prioridad_id",)),
        ("estado", ("estado",)),
        ("ficha", ("ficha", "codigo_ficha")),
        ("fecha_operacion", ("fecha_operacion",)),
        ("fecha_recepcion", ("fecha_recepcion",)),
        ("fecha_llamado_fact", ("fecha_llamado_fact",)),
        ("fecha_inicio_fact", ("fecha_inicio_fact",)),
        ("fecha_fin_fact", ("fecha_fin_fact",)),
        ("letra", ("letra",)),
        ("nombre_eps", ("nombre_eps",)),
        ("facturador_username", ("facturador_username", "username")),
    )
    for target, sources in mappings:
        if out.get(target) is not None:
            continue
        val = _pick(d, *sources)
        if val is not None:
            out[target] = val
    for canon, sources in (
        ("turno_id", ("turno_id", "id")),
        ("facturador_id", ("facturador_id",)),
        ("letra_id", ("letra_id",)),
        ("prioridad_id", ("prioridad_id",)),
    ):
        val = _pick(out, *sources)
        if val is not None:
            out[canon] = val
    return out


def _turno_pk(t: dict[str, Any]) -> int | None:
    val = _pick(t, "turno_id", "id")
    return int(val) if val is not None else None


def _turno_facturador_id(t: dict[str, Any]) -> int | None:
    val = _pick(t, "facturador_id")
    return int(val) if val is not None else None


def _turno_en_aut_ids(t: dict[str, Any], aut_ids: set[int]) -> bool:
    fid = _turno_facturador_id(t)
    return fid is not None and fid in aut_ids


_OVERRIDE_COLS = {
    "mayor_cantidad_turnos_override": "MAYOR_CANTIDAD_TURNOS_OVR",
    "dia_mayor_reporte_override": "DIA_MAYOR_REPORTE_OVR",
    "menor_cantidad_turnos_override": "MENOR_CANTIDAD_TURNOS_OVR",
    "dia_menor_reporte_override": "DIA_MENOR_REPORTE_OVR",
    "promedio_turnos_dia_override": "PROMEDIO_TURNOS_DIA_OVR",
    "turnos_cancelados_override": "TURNOS_CANCELADOS_OVR",
    "promedio_turnos_mes_override": "PROMEDIO_TURNOS_MES_OVR",
    "turnos_pendientes_meta_override": "TURNOS_PENDIENTES_META_OVR",
    "gestion_tiempos_atencion_pct_override": "GESTION_TIEMPOS_ATENCION_PCT_OVR",
    "estado_gestion_sala_override": "ESTADO_GESTION_SALA_OVR",
    "cumplimiento_oportunidad_override": "CUMPLIMIENTO_OPORTUNIDAD_OVR",
}


def _anio_mes_key(fecha_fin: date) -> str:
    return f"{fecha_fin.year:04d}-{fecha_fin.month:02d}"


def _resolve_mes_analisis(mes_analisis: str | None, fecha_fin: date) -> str:
    if mes_analisis and len(mes_analisis) == 7 and mes_analisis[4] == "-":
        y, m = int(mes_analisis[:4]), int(mes_analisis[5:7])
        if 1 <= m <= 12:
            return f"{y:04d}-{m:02d}"
    return _anio_mes_key(fecha_fin)


def _fecha_ref_en_rango(row: dict[str, Any], ini: date, fin: date) -> bool:
    dt = _fecha_ref_atencion(row)
    if not dt:
        return False
    d = dt.date() if isinstance(dt, datetime) else dt
    return ini <= d <= fin


def _filtrar_turnos_rango(turnos: list[dict[str, Any]], ini: date, fin: date) -> list[dict[str, Any]]:
    return [t for t in turnos if _fecha_ref_en_rango(t, ini, fin)]


def _es_letra_autorizaciones_seed(nombre_eps: str | None) -> bool:
    """Solo para semilla inicial única; el runtime usa DIGITURNO_PROD_AUT_LETRAS."""
    raw = (nombre_eps or "").upper()
    return "AUTORIZ" in raw or "PROGRAM" in raw or "LÍNEA" in raw or "LINEA" in raw


def _prioridad_config_key(prioridad_id: int) -> str:
    return f"prio:{int(prioridad_id)}"


def _canonical_config_key(raw: str) -> str:
    """PK en `DIGITURNO_PROD_AUT_LETRAS`: EPS `strip().upper()`, prioridad `prio:{id}`."""
    k = (raw or "").strip()
    if not k:
        return ""
    if k.lower().startswith("prio:"):
        suffix = k.split(":", 1)[-1].strip()
        if suffix.isdigit():
            return _prioridad_config_key(int(suffix))
        return k.lower()
    return k.upper()


def load_catalogo_sistema_letras(db: Session) -> list[dict[str, Any]]:
    """Letras por EPS + prioridades vía ORM (mismo origen que `/admin/digiturno/letras-eps`)."""
    items: list[dict[str, Any]] = []
    letras = (
        db.query(DigiturnoLetraAtencion)
        .filter(DigiturnoLetraAtencion.activo == 1)
        .order_by(DigiturnoLetraAtencion.letra.asc())
        .all()
    )
    for row in letras:
        key = _canonical_config_key(row.letra)
        items.append(
            {
                "letra": key,
                "entidad": row.nombre_eps,
                "origen": "eps",
                "letra_id": int(row.id),
                "prioridad_id": None,
            }
        )
    prios = (
        db.query(DigiturnoPrioridad)
        .filter(DigiturnoPrioridad.activo == 1)
        .order_by(DigiturnoPrioridad.nombre.asc())
        .all()
    )
    for row in prios:
        pid = int(row.id)
        items.append(
            {
                "letra": _prioridad_config_key(pid),
                "entidad": row.nombre,
                "origen": "prioridad",
                "letra_id": None,
                "prioridad_id": pid,
            }
        )
    items.sort(key=lambda x: str(x["letra"]).upper())
    return items


def _load_activa_map(db: Session) -> dict[str, bool]:
    rows = db.execute(
        text(
            """
            SELECT LETRA AS letra, ACTIVA AS activa
            FROM DIGITURNO_PROD_AUT_LETRAS
            """
        )
    ).fetchall()
    result: dict[str, bool] = {}
    for r in rows:
        d = _row_dict(r)
        letra = _canonical_config_key(str(d.get("letra") or ""))
        if letra:
            result[letra] = int(d.get("activa") or 0) == 1
    return result


def sync_prod_aut_letras_catalog(db: Session) -> None:
    """Inserta filas faltantes para letras/prioridades nuevas en el catálogo (activa=0)."""
    catalog = load_catalogo_sistema_letras(db)
    existing = set(_load_activa_map(db).keys())
    inserted = False
    for item in catalog:
        key = _canonical_config_key(str(item["letra"]))
        if not key or key in existing:
            continue
        db.execute(
            text(
                """
                INSERT INTO DIGITURNO_PROD_AUT_LETRAS (LETRA, ACTIVA)
                VALUES (:letra, 0)
                """
            ),
            {"letra": key},
        )
        inserted = True
    if inserted:
        db.commit()


def seed_prod_aut_letras_inicial(db: Session) -> None:
    """Semilla única si la tabla está vacía (no borra configuración existente)."""
    cnt = int(db.execute(text("SELECT COUNT(*) FROM DIGITURNO_PROD_AUT_LETRAS")).scalar() or 0)
    if cnt > 0:
        return
    catalog = load_catalogo_sistema_letras(db)
    for item in catalog:
        activa = 0
        if item["origen"] == "eps" and _es_letra_autorizaciones_seed(item.get("entidad")):
            activa = 1
        db.execute(
            text(
                """
                INSERT INTO DIGITURNO_PROD_AUT_LETRAS (LETRA, ACTIVA)
                VALUES (:letra, :activa)
                """
            ),
            {"letra": _canonical_config_key(str(item["letra"])), "activa": activa},
        )
    db.commit()


def build_catalogo_letras_response(db: Session) -> list[dict[str, Any]]:
    sync_prod_aut_letras_catalog(db)
    activa_map = _load_activa_map(db)
    out: list[dict[str, Any]] = []
    for item in load_catalogo_sistema_letras(db):
        key = _canonical_config_key(str(item["letra"]))
        out.append(
            {
                "letra": key,
                "entidad": item.get("entidad"),
                "activa": activa_map.get(key, False),
                "origen": item.get("origen"),
            }
        )
    return out


def save_letras_produccion_aut(db: Session, letras_activas: list[str]) -> list[dict[str, Any]]:
    sync_prod_aut_letras_catalog(db)
    active_set = {_canonical_config_key(str(x)) for x in letras_activas if _canonical_config_key(str(x))}
    catalog = load_catalogo_sistema_letras(db)
    valid_keys = {_canonical_config_key(str(c["letra"])) for c in catalog}
    unknown = active_set - valid_keys
    if unknown:
        raise ValueError(f"Letras desconocidas en catálogo: {', '.join(sorted(unknown)[:8])}")
    activa_map = _load_activa_map(db)
    for item in catalog:
        key = _canonical_config_key(str(item["letra"]))
        if not key:
            continue
        new_val = 1 if key in active_set else 0
        if key in activa_map:
            if (activa_map[key] and new_val == 0) or (not activa_map[key] and new_val == 1):
                db.execute(
                    text(
                        """
                        UPDATE DIGITURNO_PROD_AUT_LETRAS
                        SET ACTIVA = :activa, FECHA_ACTUALIZACION = SYSTIMESTAMP
                        WHERE LETRA = :letra
                        """
                    ),
                    {"letra": key, "activa": new_val},
                )
        else:
            db.execute(
                text(
                    """
                    INSERT INTO DIGITURNO_PROD_AUT_LETRAS (LETRA, ACTIVA)
                    VALUES (:letra, :activa)
                    """
                ),
                {"letra": key, "activa": new_val},
            )
    db.commit()
    return build_catalogo_letras_response(db)


def _active_catalog_items(db: Session) -> list[dict[str, Any]]:
    sync_prod_aut_letras_catalog(db)
    activa_map = _load_activa_map(db)
    return [c for c in load_catalogo_sistema_letras(db) if activa_map.get(str(c["letra"]), False)]


def _clasificar_minutos(mins: float | None) -> str:
    if mins is None:
        return "sin_datos"
    if mins < 0:
        return "sin_datos"
    if mins < 10:
        return "0_10"
    if mins < 15:
        return "10_15"
    if mins < 20:
        return "15_20"
    if mins <= 30:
        return "20_30"
    if mins <= 40:
        return "30_40"
    if mins <= 60:
        return "40_60"
    if mins <= 120:
        return "60_120"
    return "gt_120"


def _es_turno_atendido_aut(row: dict[str, Any]) -> bool:
    if _turno_facturador_id(row) is None and row.get("fecha_llamado_fact") is None:
        return False
    return (
        row.get("fecha_inicio_fact") is not None
        or row.get("fecha_fin_fact") is not None
        or row.get("fecha_llamado_fact") is not None
    )


def _fecha_ref_atencion(row: dict[str, Any]) -> datetime | None:
    return (
        ensure_bogota_naive(row.get("fecha_fin_fact"))
        or ensure_bogota_naive(row.get("fecha_inicio_fact"))
        or ensure_bogota_naive(row.get("fecha_llamado_fact"))
    )


def _load_autorizadores(db: Session, ini: date, fin: date) -> list[dict[str, Any]]:
    """Todos los usuarios con rol AUTORIZACIONES (ORM), sin depender de turnos en el rango."""
    del ini, fin
    rows = (
        db.query(Usuario)
        .filter(func.upper(func.trim(Usuario.rol)) == "AUTORIZACIONES")
        .order_by(Usuario.username.asc())
        .all()
    )
    return [
        {
            "usuario_id": int(u.id),
            "username": str(u.username or ""),
            "activo": int(u.activo or 0),
        }
        for u in rows
    ]


def _load_turnos_aut(db: Session, ini: date, fin: date) -> list[dict[str, Any]]:
    """Turnos atendidos solo por usuarios con rol AUTORIZACIONES."""
    sql = f"""
    SELECT
        t.ID AS turno_id,
        t.CODIGO_FICHA AS ficha,
        t.LETRA_ID AS letra_id,
        t.FACTURADOR_ID AS facturador_id,
        t.ESTADO AS estado,
        t.FECHA_OPERACION AS fecha_operacion,
        t.FECHA_RECEPCION AS fecha_recepcion,
        t.FECHA_LLAMADO_FACT AS fecha_llamado_fact,
        t.FECHA_INICIO_FACT AS fecha_inicio_fact,
        t.FECHA_FIN_FACT AS fecha_fin_fact,
        l.LETRA AS letra,
        l.NOMBRE_EPS AS nombre_eps,
        t.PRIORIDAD_ID AS prioridad_id
    FROM DIGITURNO_TURNOS t
    LEFT JOIN DIGITURNO_LETRAS_ATENCION l ON l.ID = t.LETRA_ID
    WHERE (
        t.FECHA_OPERACION BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
        OR (
          t.FECHA_INICIO_FACT IS NOT NULL
          AND TRUNC(t.FECHA_INICIO_FACT) BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
        )
        OR (
          t.FECHA_FIN_FACT IS NOT NULL
          AND TRUNC(t.FECHA_FIN_FACT) BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
        )
        OR (
          t.FECHA_LLAMADO_FACT IS NOT NULL
          AND TRUNC(t.FECHA_LLAMADO_FACT) BETWEEN TO_DATE(:ini, 'YYYY-MM-DD') AND TO_DATE(:fin, 'YYYY-MM-DD')
        )
      )
      AND t.FACTURADOR_ID IN (
        SELECT u.ID FROM LLAMADOR_USUARIOS u WHERE {SQL_USUARIO_ROL_AUTORIZACIONES}
      )
    ORDER BY t.FECHA_INICIO_FACT NULLS LAST, t.ID ASC
    """
    params = {"ini": ini.strftime("%Y-%m-%d"), "fin": fin.strftime("%Y-%m-%d")}
    rows = _rows_as_dicts(db.execute(text(sql), params).mappings().all())
    return [_normalize_turno_aut_row(r) for r in rows]


def _load_config_row(
    db: Session, anio_mes: str, usuario_id: int | None
) -> dict[str, Any] | None:
    if usuario_id is None:
        q = """
        SELECT * FROM DIGITURNO_PROD_AUT_CONFIG
        WHERE ANIO_MES = :anio_mes AND USUARIO_ID IS NULL
        """
        row = db.execute(text(q), {"anio_mes": anio_mes}).mappings().first()
    else:
        q = """
        SELECT * FROM DIGITURNO_PROD_AUT_CONFIG
        WHERE ANIO_MES = :anio_mes AND USUARIO_ID = :uid
        """
        row = db.execute(text(q), {"anio_mes": anio_mes, "uid": usuario_id}).mappings().first()
    return _row_dict(row) if row else None


def _merge_config(
    general: dict[str, Any] | None, specific: dict[str, Any] | None
) -> dict[str, Any]:
    base = {
        "dias_trabajo_presencial": 30,
        "cumplimiento_mensual_meta": 1000,
        "meta_tiempos_gestion_sala_pct": 80.0,
    }
    src = general or {}
    sp = specific or {}
    for key, col in (
        ("dias_trabajo_presencial", "dias_trabajo_presencial"),
        ("cumplimiento_mensual_meta", "cumplimiento_mensual_meta"),
        ("meta_tiempos_gestion_sala_pct", "meta_tiempos_gestion_sala_pct"),
    ):
        if sp.get(col) is not None:
            base[key] = sp[col]
        elif src.get(col) is not None:
            base[key] = src[col]
    overrides: dict[str, Any] = {}
    for py_key, col in _OVERRIDE_COLS.items():
        col_lc = col.lower()
        val = sp.get(col_lc) if sp.get(col_lc) is not None else src.get(col_lc)
        if val is not None:
            overrides[py_key] = val
    base["overrides"] = overrides
    return base


def load_config_merged(db: Session, anio_mes: str, usuario_id: int | None) -> dict[str, Any]:
    general = _load_config_row(db, anio_mes, None)
    specific = _load_config_row(db, anio_mes, usuario_id) if usuario_id else None
    return _merge_config(general, specific)


def save_config_parametros(
    db: Session,
    *,
    anio_mes: str,
    usuario_id: int | None,
    reset_overrides: bool,
    payload: dict[str, Any],
) -> dict[str, Any]:
    existing = _load_config_row(db, anio_mes, usuario_id)
    cols_set: list[str] = []
    params: dict[str, Any] = {"anio_mes": anio_mes, "uid": usuario_id}

    def bind(name: str, val: Any) -> None:
        cols_set.append(f"{name} = :{name.lower()}")
        params[name.lower()] = val

    for field in ("dias_trabajo_presencial", "cumplimiento_mensual_meta", "meta_tiempos_gestion_sala_pct"):
        if field in payload and payload[field] is not None:
            col = {
                "dias_trabajo_presencial": "DIAS_TRABAJO_PRESENCIAL",
                "cumplimiento_mensual_meta": "CUMPLIMIENTO_MENSUAL_META",
                "meta_tiempos_gestion_sala_pct": "META_TIEMPOS_GESTION_SALA_PCT",
            }[field]
            bind(col, payload[field])

    if reset_overrides:
        for col in _OVERRIDE_COLS.values():
            bind(col, None)
    else:
        for py_key, col in _OVERRIDE_COLS.items():
            if py_key in payload:
                bind(col, payload[py_key])

    if existing:
        if not cols_set:
            db.commit()
            return load_config_merged(db, anio_mes, usuario_id)
        sql = f"""
        UPDATE DIGITURNO_PROD_AUT_CONFIG
        SET {", ".join(cols_set)}, FECHA_ACTUALIZACION = SYSTIMESTAMP
        WHERE ANIO_MES = :anio_mes AND {"USUARIO_ID IS NULL" if usuario_id is None else "USUARIO_ID = :uid"}
        """
        db.execute(text(sql), params)
    else:
        ins_cols = ["ANIO_MES", "USUARIO_ID", "DIAS_TRABAJO_PRESENCIAL", "CUMPLIMIENTO_MENSUAL_META", "META_TIEMPOS_GESTION_SALA_PCT"]
        ins_vals = [":anio_mes", ":uid", ":dias_trabajo_presencial", ":cumplimiento_mensual_meta", ":meta_tiempos_gestion_sala_pct"]
        params.setdefault("dias_trabajo_presencial", payload.get("dias_trabajo_presencial", 30))
        params.setdefault("cumplimiento_mensual_meta", payload.get("cumplimiento_mensual_meta", 1000))
        params.setdefault("meta_tiempos_gestion_sala_pct", payload.get("meta_tiempos_gestion_sala_pct", 80))
        for py_key, col in _OVERRIDE_COLS.items():
            if reset_overrides:
                continue
            if py_key in payload:
                ins_cols.append(col)
                ins_vals.append(f":{col.lower()}")
                params[col.lower()] = payload[py_key]
        sql = f"""
        INSERT INTO DIGITURNO_PROD_AUT_CONFIG ({", ".join(ins_cols)})
        VALUES ({", ".join(ins_vals)})
        """
        db.execute(text(sql), params)
    db.commit()
    return load_config_merged(db, anio_mes, usuario_id)


def _build_rangos_counts(turnos: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], float]:
    counts: dict[str, int] = {k: 0 for _, k in _RANGOS_TIEMPO}
    valid = 0
    within_30 = 0
    for t in turnos:
        sec = _atencion_seg(t)
        if sec is None:
            key = "sin_datos"
        else:
            valid += 1
            mins = sec / 60.0
            key = _clasificar_minutos(mins)
            if key in ("0_10", "10_15", "15_20", "20_30"):
                within_30 += 1
        counts[key] = counts.get(key, 0) + 1
    pct_30 = round((within_30 / valid) * 100, 2) if valid else 0.0
    total = max(1, sum(counts.values()))
    out = []
    for label, key in _RANGOS_TIEMPO:
        cnt = counts.get(key, 0)
        out.append(
            {
                "rango": label,
                "rango_key": key,
                "cantidad": cnt,
                "porcentaje": round((cnt / total) * 100, 2),
                "dentro_meta_30_min": key in ("0_10", "10_15", "15_20", "20_30"),
            }
        )
    return out, pct_30


def _calc_destacados(
    turnos_scope: list[dict[str, Any]],
    turnos_area: list[dict[str, Any]],
    config: dict[str, Any],
    *,
    dias_en_rango: int,
) -> dict[str, Any]:
    ovs = config.get("overrides") or {}
    by_day: dict[int, int] = defaultdict(int)
    cancelados = 0
    for t in turnos_scope:
        if not _es_turno_atendido_aut(t):
            continue
        dt = _fecha_ref_atencion(t)
        if dt:
            by_day[int(dt.day)] += 1
        if str(t.get("estado") or "").upper() == "ANULADO":
            cancelados += 1

    total = sum(by_day.values())
    dia_max = max(by_day.items(), key=lambda x: x[1]) if by_day else (None, 0)
    dia_min = min(by_day.items(), key=lambda x: x[1]) if by_day else (None, 0)
    dias_pres = len([d for d, c in by_day.items() if c > 0])

    auto_mayor_cant = dia_max[1] if dia_max[0] else 0
    auto_dia_mayor = dia_max[0]
    auto_menor_cant = dia_min[1] if dia_min[0] else 0
    auto_dia_menor = dia_min[0]
    auto_prom_dia = round(total / max(1, dias_pres), 2)
    meta = int(config.get("cumplimiento_mensual_meta") or 1000)
    auto_pendientes = meta - total
    _, pct_gestion = _build_rangos_counts(turnos_scope)
    meta_pct = float(config.get("meta_tiempos_gestion_sala_pct") or 80)
    estado_gestion = "CUMPLE" if pct_gestion >= meta_pct else "NO_CUMPLE"
    cumpl_oport = "CUMPLE" if total >= meta else "NO_CUMPLE"

    meses_area = defaultdict(int)
    for t in turnos_area:
        if not _es_turno_atendido_aut(t):
            continue
        dt = _fecha_ref_atencion(t)
        if dt:
            meses_area[dt.month] += 1
    prom_mes = round(sum(meses_area.values()) / max(1, len(meses_area)), 2)

    def pick(auto_val: Any, key: str) -> tuple[Any, bool]:
        if key in ovs and ovs[key] is not None:
            return ovs[key], True
        return auto_val, False

    mayor_c, o1 = pick(auto_mayor_cant, "mayor_cantidad_turnos_override")
    dia_may, o2 = pick(auto_dia_mayor, "dia_mayor_reporte_override")
    menor_c, o3 = pick(auto_menor_cant, "menor_cantidad_turnos_override")
    dia_men, o4 = pick(auto_dia_menor, "dia_menor_reporte_override")
    prom_d, o5 = pick(auto_prom_dia, "promedio_turnos_dia_override")
    canc, o6 = pick(cancelados, "turnos_cancelados_override")
    prom_m, o7 = pick(prom_mes, "promedio_turnos_mes_override")
    pend, o8 = pick(auto_pendientes, "turnos_pendientes_meta_override")
    gest_pct, o9 = pick(pct_gestion, "gestion_tiempos_atencion_pct_override")
    est_g, o10 = pick(estado_gestion, "estado_gestion_sala_override")
    cum_op, o11 = pick(cumpl_oport, "cumplimiento_oportunidad_override")

    dias_trabajo = int(config.get("dias_trabajo_presencial") or 30)

    return {
        "dias_trabajo_presencial": {
            "valor": dias_trabajo,
            "override": False,
        },
        "mayor_cantidad_turnos": {"valor": mayor_c, "override": o1},
        "dia_mayor_reporte": {"valor": dia_may, "override": o2},
        "menor_cantidad_turnos": {"valor": menor_c, "override": o3},
        "dia_menor_reporte": {"valor": dia_men, "override": o4},
        "promedio_turnos_dia": {"valor": prom_d, "override": o5},
        "turnos_cancelados": {"valor": canc, "override": o6},
        "cumplimiento_mensual_meta": {
            "valor": meta,
            "override": False,
        },
        "promedio_turnos_mes": {"valor": prom_m, "override": o7},
        "turnos_pendientes_meta": {"valor": pend, "override": o8},
        "estado_gestion_sala": {"valor": est_g, "override": o10},
        "meta_tiempos_gestion_sala_pct": {
            "valor": meta_pct,
            "override": False,
        },
        "gestion_tiempos_atencion_pct": {"valor": gest_pct, "override": o9},
        "cumplimiento_oportunidad": {"valor": cum_op, "override": o11},
        "dias_con_atencion_en_rango": dias_pres,
        "dias_en_rango_calendario": dias_en_rango,
    }


def produccion_autorizaciones(
    db: Session,
    fecha_inicio: date | None,
    fecha_fin: date | None,
    usuario_id: int | None = None,
    mes_analisis: str | None = None,
) -> dict[str, Any]:
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    anio_mes = _resolve_mes_analisis(mes_analisis, fin)
    mes_anio = int(anio_mes[:4])
    mes_mes = int(anio_mes[5:7])
    dias_en_mes = monthrange(mes_anio, mes_mes)[1]
    dias_rango = (fin - ini).days + 1

    catalogo_letras = build_catalogo_letras_response(db)
    active_items = _active_catalog_items(db)
    active_letra_ids = {int(x["letra_id"]) for x in active_items if x.get("letra_id") is not None}
    active_prio_ids = {int(x["prioridad_id"]) for x in active_items if x.get("prioridad_id") is not None}

    autorizadores = _load_autorizadores(db, ini, fin)
    aut_ids = {int(a["usuario_id"]) for a in autorizadores if a.get("usuario_id") is not None}
    usernames = [str(a["username"]) for a in autorizadores if a.get("username")]
    nombres = fetch_idemed_by_usernames(db, usernames) if usernames else {}

    turnos_raw = [t for t in _load_turnos_aut(db, ini, fin) if _turno_en_aut_ids(t, aut_ids)]
    turnos_all = _filtrar_turnos_rango(turnos_raw, ini, fin)

    turnos_area = turnos_all
    turnos_scope = turnos_all
    if usuario_id is not None:
        uid_filtro = int(usuario_id)
        turnos_scope = [t for t in turnos_all if _turno_facturador_id(t) == uid_filtro]

    config = load_config_merged(db, anio_mes, usuario_id)

    total_area = len(
        {pk for t in turnos_area if _es_turno_atendido_aut(t) and (pk := _turno_pk(t)) is not None}
    )
    total_usuario = len(
        {pk for t in turnos_scope if _es_turno_atendido_aut(t) and (pk := _turno_pk(t)) is not None}
    )
    participacion = round((total_usuario / total_area) * 100, 2) if total_area and usuario_id else (
        round(100.0, 2) if usuario_id and total_area == 0 else 0.0
    )
    if usuario_id is None:
        participacion = 100.0 if total_area else 0.0

    # Turnos por día 1..31 del mes_analisis (intersección con rango Desde..Hasta)
    by_day_month: dict[int, int] = defaultdict(int)
    for t in turnos_scope:
        if not _es_turno_atendido_aut(t):
            continue
        dt = _fecha_ref_atencion(t)
        if not dt or dt.year != mes_anio or dt.month != mes_mes:
            continue
        d_ref = dt.date() if isinstance(dt, datetime) else dt
        if d_ref < ini or d_ref > fin:
            continue
        by_day_month[int(dt.day)] += 1
    turnos_por_dia = [
        {"dia": d, "cantidad": by_day_month.get(d, 0)} for d in range(1, dias_en_mes + 1)
    ]

    # Por mes ene-dic del año de mes_analisis (evolución anual del usuario/filtro)
    today = today_bogota()
    year_ini = date(mes_anio, 1, 1)
    year_fin = date(mes_anio, 12, 31)
    if mes_anio == today.year:
        year_fin = min(year_fin, today)
    turnos_year_raw = [
        t for t in _load_turnos_aut(db, year_ini, year_fin) if _turno_en_aut_ids(t, aut_ids)
    ]
    turnos_year = _filtrar_turnos_rango(turnos_year_raw, year_ini, year_fin)
    turnos_year_scope = turnos_year
    if usuario_id is not None:
        uid_filtro = int(usuario_id)
        turnos_year_scope = [t for t in turnos_year if _turno_facturador_id(t) == uid_filtro]
    by_month: dict[int, int] = defaultdict(int)
    for t in turnos_year_scope:
        if not _es_turno_atendido_aut(t):
            continue
        dt = _fecha_ref_atencion(t)
        if not dt or dt.year != mes_anio:
            continue
        by_month[int(dt.month)] += 1
    turnos_por_mes = [
        {"mes": m, "mes_nombre": _MESES_ES[m - 1], "cantidad": by_month.get(m, 0)} for m in range(1, 13)
    ]

    letra_agg: dict[int, list[int]] = defaultdict(list)
    prio_agg: dict[int, list[int]] = defaultdict(list)
    for t in turnos_scope:
        if not _es_turno_atendido_aut(t):
            continue
        sec = _atencion_seg(t)
        sec_val = sec if sec is not None else -1
        lid = t.get("letra_id")
        if lid is not None:
            lid_i = int(lid)
            if lid_i in active_letra_ids:
                letra_agg[lid_i].append(sec_val)
        pid = t.get("prioridad_id")
        if pid is not None:
            pid_i = int(pid)
            if pid_i in active_prio_ids:
                prio_agg[pid_i].append(sec_val)

    letras_aut: list[dict[str, Any]] = []
    for item in active_items:
        if item["origen"] == "eps" and item.get("letra_id") is not None:
            lid = int(item["letra_id"])
            secs = [s for s in letra_agg.get(lid, []) if s >= 0]
            cnt = len(letra_agg.get(lid, []))
            avg_min = round((sum(secs) / len(secs)) / 60.0, 2) if secs else None
            letras_aut.append(
                {
                    "letra_id": lid,
                    "letra": item.get("letra"),
                    "significado_entidad": item.get("entidad"),
                    "cantidad_turnos": cnt,
                    "promedio_minutos_atencion": avg_min,
                    "origen": "eps",
                }
            )
        elif item["origen"] == "prioridad" and item.get("prioridad_id") is not None:
            pid = int(item["prioridad_id"])
            secs = [s for s in prio_agg.get(pid, []) if s >= 0]
            cnt = len(prio_agg.get(pid, []))
            avg_min = round((sum(secs) / len(secs)) / 60.0, 2) if secs else None
            letras_aut.append(
                {
                    "letra_id": None,
                    "letra": item.get("letra"),
                    "significado_entidad": item.get("entidad"),
                    "cantidad_turnos": cnt,
                    "promedio_minutos_atencion": avg_min,
                    "origen": "prioridad",
                }
            )
    letras_aut.sort(key=lambda x: (-int(x["cantidad_turnos"]), str(x["letra"] or "")))

    rangos, pct_30_scope = _build_rangos_counts(turnos_scope)

    destacados = _calc_destacados(turnos_scope, turnos_area, config, dias_en_rango=dias_rango)

    resumen: list[dict[str, Any]] = []
    for aut in autorizadores:
        uid = int(aut["usuario_id"])
        uname = str(aut["username"] or "")
        nombre = nombres.get(uname.upper()) or uname
        uturnos = [
            t for t in turnos_all if _turno_facturador_id(t) == uid and _es_turno_atendido_aut(t)
        ]
        total_u = len({pk for t in uturnos if (pk := _turno_pk(t)) is not None})
        part = round((total_u / total_area) * 100, 2) if total_area else 0.0
        _, pct_30_u = _build_rangos_counts(uturnos)
        secs = [s for s in (_atencion_seg(t) for t in uturnos) if s is not None]
        prom_min = round((sum(secs) / len(secs)) / 60.0, 2) if secs else None
        cancel = sum(1 for t in uturnos if str(t.get("estado") or "").upper() == "ANULADO")
        resumen.append(
            {
                "usuario_id": uid,
                "username": uname,
                "nombre": nombre,
                "turnos_atendidos": total_u,
                "participacion_pct": part,
                "promedio_minutos_atencion": prom_min,
                "pct_cumplimiento_30_min": pct_30_u,
                "turnos_cancelados": cancel,
            }
        )

    usuario_nombre = None
    if usuario_id is not None:
        match = next((r for r in resumen if r["usuario_id"] == int(usuario_id)), None)
        usuario_nombre = match["nombre"] if match else None

    meta = int(config.get("cumplimiento_mensual_meta") or 1000)
    pendientes = meta - total_usuario if usuario_id else meta - total_area

    operadores = produccion_operadores_autorizaciones(db, ini, fin, usuario_id)

    return {
        "fecha_inicio": ini.isoformat(),
        "fecha_fin": fin.isoformat(),
        "anio_mes": anio_mes,
        "mes_analisis": anio_mes,
        "usuario_id": usuario_id,
        "usuario_nombre": usuario_nombre,
        "kpis": {
            "total_turnos_area": total_area,
            "total_turnos_usuario": total_usuario if usuario_id else total_area,
            "participacion_pct": participacion,
            "cumplimiento_meta": meta,
            "turnos_pendientes_meta": pendientes,
            "gestion_tiempos_30_min_pct": pct_30_scope,
        },
        "datos_destacados": destacados,
        "config": {
            "dias_trabajo_presencial": config.get("dias_trabajo_presencial"),
            "cumplimiento_mensual_meta": config.get("cumplimiento_mensual_meta"),
            "meta_tiempos_gestion_sala_pct": config.get("meta_tiempos_gestion_sala_pct"),
        },
        "dias_en_mes": dias_en_mes,
        "turnos_por_dia": turnos_por_dia,
        "turnos_por_mes": turnos_por_mes,
        "catalogo_letras": catalogo_letras,
        "letras_autorizaciones": letras_aut,
        "rangos_tiempo": rangos,
        "resumen_usuarios": resumen,
        "operadores": operadores,
        "usuarios_disponibles": [
            {"usuario_id": r["usuario_id"], "username": r["username"], "nombre": r["nombre"]}
            for r in resumen
        ],
    }


def periodo_bogota_bounds(periodo: str | None) -> tuple[date, date, str]:
    """Primer y último día del mes `YYYY-MM` en calendario Colombia (naive date)."""
    today = today_bogota()
    if periodo and len(periodo) == 7 and periodo[4] == "-":
        y = int(periodo[:4])
        m = int(periodo[5:7])
        if m < 1 or m > 12:
            raise ValueError("periodo inválido")
    else:
        y, m = today.year, today.month
        periodo = f"{y:04d}-{m:02d}"
    ini = date(y, m, 1)
    fin = date(y, m, monthrange(y, m)[1])
    return ini, fin, periodo


def mi_produccion_rango_bogota(
    fecha_inicio: date | None,
    fecha_fin: date | None,
    mes_analisis: str | None,
    periodo: str | None,
) -> tuple[date, date, str]:
    """Rango por defecto: día 1 del mes actual → hoy (America/Bogota)."""
    today = today_bogota()
    mes = mes_analisis or periodo or f"{today.year:04d}-{today.month:02d}"

    if fecha_inicio is None and fecha_fin is None:
        y, m = int(mes[:4]), int(mes[5:7])
        if m < 1 or m > 12:
            raise ValueError("mes_analisis o periodo inválido")
        ini = date(y, m, 1)
        if y == today.year and m == today.month:
            fin = today
        else:
            fin = date(y, m, monthrange(y, m)[1])
        return ini, fin, f"{y:04d}-{m:02d}"

    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    mes_key = _resolve_mes_analisis(mes_analisis or periodo, fin)
    return ini, fin, mes_key


def mi_produccion_autorizaciones_personal(
    db: Session,
    usuario_id: int,
    *,
    fecha_inicio: date | None = None,
    fecha_fin: date | None = None,
    mes_analisis: str | None = None,
    periodo: str | None = None,
) -> dict[str, Any]:
    ini, fin, mes_key = mi_produccion_rango_bogota(
        fecha_inicio, fecha_fin, mes_analisis, periodo
    )
    raw = produccion_autorizaciones(
        db, ini, fin, int(usuario_id), mes_analisis=mes_key
    )

    resumen = raw.pop("resumen_usuarios", [])
    raw.pop("operadores", None)
    raw.pop("usuarios_disponibles", None)
    raw.pop("catalogo_letras", None)

    fila = next(
        (
            r
            for r in resumen
            if int(_pick(r, "usuario_id", "id") or usuario_id) == int(usuario_id)
        ),
        None,
    )
    prom_min = fila.get("promedio_minutos_atencion") if fila else None

    kpis = dict(raw.get("kpis") or {})
    total_u = int(kpis.get("total_turnos_usuario") or 0)
    total_area = int(kpis.get("total_turnos_area") or 0)
    kpis["total_turnos_usuario_mes"] = total_u
    kpis["total_turnos_area_mes"] = total_area
    kpis["porcentaje_participacion"] = float(kpis.get("participacion_pct") or 0)
    kpis["promedio_minutos_atencion"] = prom_min

    raw["periodo"] = mes_key
    raw["mes_analisis"] = mes_key
    raw["kpis"] = kpis
    raw["solo_lectura"] = True
    return raw