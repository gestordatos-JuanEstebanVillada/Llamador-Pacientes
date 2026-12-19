"""Blindaje médico exclusivo para GET /admin/digiturno/trazabilidad/pacientes (solo lectura Oracle)."""

from __future__ import annotations

import logging
import re
import unicodedata
from datetime import date, datetime
from difflib import SequenceMatcher
from typing import Any

from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

from app.services.digiturno_trazabilidad_times import (
    ESTADO_ATENDIDO_AUTORIZACIONES,
    ESTADO_ATENDIDO_MEDICO,
    ESTADO_PENDIENTE_MEDICO,
)
from app.utils.timezone import sec_between_nonneg, utc_naive_to_bogota

logger = logging.getLogger(__name__)

_CEDULAS_BATCH = 500
_ORACLE_MEDICO_ID_BASE = 900_000_000
_FUZZY_MIN_RATIO = 0.86
_MIN_NAME_TOKENS = 2

_ORIGEN_LLAMADOR_AGENDA = "llamador_agenda"
_ORIGEN_LLAMADOR_MANUAL = "llamador_manual"
_ORIGEN_ORACLE = "oracle_citest"

_LLAMADAS_RANGO_SQL = """
SELECT
    ll.ID AS llamada_id,
    ll.FECHA_LLAMADA AS fecha_llamada,
    ll.MEDICO_ID AS medico_id,
    ll.PACIENTE_NOMBRE AS paciente_nombre,
    con.SALA_ID AS sala_id,
    sal.SEDE_ID AS sede_id,
    m.NOMBRE AS medico_nombre
FROM LLAMADOR_LLAMADAS ll
INNER JOIN LLAMADOR_CONSULTORIOS con ON con.ID = ll.CONSULTORIO_ID
INNER JOIN LLAMADOR_SALAS sal ON sal.ID = con.SALA_ID
LEFT JOIN LLAMADOR_MEDICOS m ON m.ID = ll.MEDICO_ID
WHERE TRUNC(ll.FECHA_LLAMADA) >= TO_DATE(:ini, 'YYYY-MM-DD')
  AND TRUNC(ll.FECHA_LLAMADA) <= TO_DATE(:fin, 'YYYY-MM-DD')
  AND (:sede_id IS NULL OR sal.SEDE_ID = :sede_id)
ORDER BY ll.FECHA_LLAMADA ASC
"""

_CITAS_BLINDAJE_BATCH_SQL = """
SELECT
    c.ROWID AS row_id,
    REPLACE(TRIM(TO_CHAR(c.citcar)), ' ', '') AS cedula_norm,
    TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) AS fecha_cita,
    UPPER(TRIM(c.citest)) AS citest,
    TO_CHAR(c.cithor, 'HH12:MI AM') AS cithor_texto,
    TO_CHAR(c.citdur, 'HH24:MI:SS') AS citdur_raw,
    TRIM(TO_CHAR(c.citmed)) AS medcod,
    TRIM(m.mednom) AS medico_nombre,
    c.cithor AS cithor_dt
FROM cncit c
LEFT JOIN inmed m ON TRIM(TO_CHAR(c.citmed)) = TRIM(TO_CHAR(m.medcod))
WHERE UPPER(TRIM(c.citest)) IN ('T', 'P')
  AND TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) >= TO_DATE(:fecha_ini, 'YYYY-MM-DD')
  AND TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) <= TO_DATE(:fecha_fin, 'YYYY-MM-DD')
  AND REPLACE(TRIM(TO_CHAR(c.citcar)), ' ', '') IN :cedulas
ORDER BY c.cithor ASC
"""


def _clean_cedula(cedula: str | None) -> str:
    from app.utils.digiturno_cedula import es_cedula_sin_registro_almacenada

    if es_cedula_sin_registro_almacenada(cedula):
        return ""
    return (cedula or "").strip().replace(" ", "")


def _norm_nombre(val: str | None) -> str:
    raw = str(val or "").strip()
    if not raw:
        return ""
    nfkd = unicodedata.normalize("NFD", raw)
    sin = "".join(ch for ch in nfkd if unicodedata.category(ch) != "Mn")
    sin = re.sub(r"[^\w\s]", " ", sin, flags=re.UNICODE)
    return " ".join(sin.upper().split())


def _nombre_tokens(val: str | None) -> list[str]:
    n = _norm_nombre(val)
    return [t for t in n.split() if len(t) >= 2]


def _fuzzy_seguro(nombre_ficha: str | None, nombre_llamada: str | None) -> bool:
    a = _norm_nombre(nombre_ficha)
    b = _norm_nombre(nombre_llamada)
    if not a or not b:
        return False
    if a == b:
        return False
    ta, tb = _nombre_tokens(nombre_ficha), _nombre_tokens(nombre_llamada)
    if len(ta) < _MIN_NAME_TOKENS or len(tb) < _MIN_NAME_TOKENS:
        return False
    overlap = len(set(ta) & set(tb))
    if overlap < _MIN_NAME_TOKENS:
        return False
    ratio = SequenceMatcher(None, a, b).ratio()
    return ratio >= _FUZZY_MIN_RATIO


def _medico_id_oracle(medcod: str | None) -> int | None:
    raw = str(medcod or "").strip()
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw)
    if not digits:
        return None
    try:
        return _ORACLE_MEDICO_ID_BASE + int(digits[-8:])
    except ValueError:
        return None


def _format_citdur_texto(citdur_raw: str | None) -> str | None:
    raw = str(citdur_raw or "").strip()
    if not raw:
        return None
    parts = raw.split(":")
    if len(parts) < 2:
        return raw
    try:
        h = int(parts[0])
        m = int(parts[1])
        s = int(parts[2]) if len(parts) > 2 else 0
    except ValueError:
        return raw
    total_min = h * 60 + m + (1 if s >= 30 else 0)
    if total_min <= 0:
        return None
    return f"{total_min} min"


def _llamada_hora_bogota(fecha_llamada: Any) -> datetime | None:
    if fecha_llamada is None:
        return None
    if isinstance(fecha_llamada, datetime):
        return utc_naive_to_bogota(fecha_llamada).replace(tzinfo=None)
    return None


def _fetch_llamadas(db: Session, fecha_ini: date, fecha_fin: date, sede_id: int | None) -> list[dict[str, Any]]:
    params = {
        "ini": fecha_ini.strftime("%Y-%m-%d"),
        "fin": fecha_fin.strftime("%Y-%m-%d"),
        "sede_id": sede_id,
    }
    try:
        return [dict(r) for r in db.execute(text(_LLAMADAS_RANGO_SQL), params).mappings().all()]
    except Exception:
        logger.warning("blindaje fetch llamadas", exc_info=True)
        try:
            db.rollback()
        except Exception:
            pass
        return []


def _fetch_citas_oracle(
    db: Session,
    cedulas: list[str],
    fecha_ini: date,
    fecha_fin: date,
) -> dict[str, list[dict[str, Any]]]:
    norms = sorted({_clean_cedula(c) for c in cedulas if _clean_cedula(c)})
    if not norms:
        return {}
    stmt = text(_CITAS_BLINDAJE_BATCH_SQL).bindparams(bindparam("cedulas", expanding=True))
    params_base = {
        "fecha_ini": fecha_ini.strftime("%Y-%m-%d"),
        "fecha_fin": fecha_fin.strftime("%Y-%m-%d"),
    }
    index: dict[str, list[dict[str, Any]]] = {n: [] for n in norms}
    for offset in range(0, len(norms), _CEDULAS_BATCH):
        chunk = norms[offset : offset + _CEDULAS_BATCH]
        try:
            rows = db.execute(stmt, {**params_base, "cedulas": chunk}).mappings().all()
        except Exception:
            logger.warning("blindaje fetch cncit batch", exc_info=True)
            try:
                db.rollback()
            except Exception:
                pass
            continue
        for row in rows:
            cn = str(row.get("cedula_norm") or "").strip()
            if not cn:
                continue
            fc = row.get("fecha_cita")
            if isinstance(fc, datetime):
                fc = fc.date()
            if not isinstance(fc, date):
                continue
            index.setdefault(cn, []).append(
                {
                    "row_id": str(row.get("row_id")),
                    "fecha_cita": fc,
                    "citest": str(row.get("citest") or "").strip().upper(),
                    "cithor_texto": (str(row.get("cithor_texto") or "").strip() or None),
                    "citdur_texto": _format_citdur_texto(row.get("citdur_raw")),
                    "medcod": str(row.get("medcod") or "").strip(),
                    "medico_nombre": (str(row.get("medico_nombre") or "").strip() or None),
                    "cithor_dt": row.get("cithor_dt"),
                }
            )
    return index


def _es_autorizaciones(p: dict[str, Any]) -> bool:
    if p.get("estado_trazabilidad") == ESTADO_ATENDIDO_AUTORIZACIONES:
        return True
    return (str(p.get("facturador_rol") or "").strip().upper()) == "AUTORIZACIONES"


def _bloqueada_por_llamador(p: dict[str, Any]) -> bool:
    if p.get("estado_trazabilidad") != ESTADO_ATENDIDO_MEDICO:
        return False
    origen = (p.get("origen_atencion") or "").strip()
    if origen in (_ORIGEN_LLAMADOR_AGENDA, _ORIGEN_LLAMADOR_MANUAL):
        return True
    if p.get("llamado_previo"):
        return True
    return p.get("hora_llamado_medico") is not None


def _congelar_llamador_principal(p: dict[str, Any]) -> None:
    """Paso 1: traza original del Llamador — inmutable; Oracle nunca sobrescribe."""
    if not _bloqueada_por_llamador(p):
        return
    if not p.get("origen_atencion"):
        p["origen_atencion"] = _ORIGEN_LLAMADOR_AGENDA
    p["citest"] = None
    p["cithor_texto"] = None
    p["citdur_texto"] = None
    p["aviso_blindaje"] = None


def _apply_llamador_match(p: dict[str, Any], llamada: dict[str, Any], origen: str) -> None:
    hora_med = _llamada_hora_bogota(llamada.get("fecha_llamada"))
    fin_fact = p.get("hora_fin_facturacion") or p.get("hora_facturacion")
    rec = p.get("hora_recepcion")
    p["hora_llamado_medico"] = hora_med
    p["medico_id"] = int(llamada["medico_id"]) if llamada.get("medico_id") is not None else None
    p["medico_nombre"] = llamada.get("medico_nombre")
    p["demora_facturacion_medico_seg"] = sec_between_nonneg(hora_med, fin_fact)
    p["tiempo_total_seg"] = sec_between_nonneg(hora_med, rec)
    p["tiempo_total_ciclo_seg"] = p.get("tiempo_total_seg")
    p["estado_trazabilidad"] = ESTADO_ATENDIDO_MEDICO
    p["origen_atencion"] = origen
    p["llamado_previo"] = False
    p["citest"] = None
    p["cithor_texto"] = None
    p["citdur_texto"] = None
    p["aviso_blindaje"] = None


def _apply_llamador_match_previo(p: dict[str, Any], llamada: dict[str, Any], origen: str) -> None:
    """Llamado del mismo día registrado antes de recepción/facturación de esta ficha (sin Oracle)."""
    hora_med = _llamada_hora_bogota(llamada.get("fecha_llamada"))
    p["hora_llamado_medico"] = hora_med
    p["medico_id"] = int(llamada["medico_id"]) if llamada.get("medico_id") is not None else None
    p["medico_nombre"] = llamada.get("medico_nombre")
    p["demora_facturacion_medico_seg"] = None
    p["tiempo_total_seg"] = None
    p["tiempo_total_ciclo_seg"] = None
    p["estado_trazabilidad"] = ESTADO_ATENDIDO_MEDICO
    p["origen_atencion"] = origen
    p["llamado_previo"] = True
    p["citest"] = None
    p["cithor_texto"] = None
    p["citdur_texto"] = None
    p["aviso_blindaje"] = (
        "Llamado registrado en el Llamador antes de emitir o facturar esta ficha."
    )


def _apply_oracle_citest(p: dict[str, Any], cita: dict[str, Any]) -> None:
    if _bloqueada_por_llamador(p) or p.get("hora_llamado_medico") is not None or p.get("llamado_previo"):
        return
    citest = cita.get("citest") or "T"
    p["estado_trazabilidad"] = ESTADO_ATENDIDO_MEDICO
    p["medico_id"] = _medico_id_oracle(cita.get("medcod"))
    p["medico_nombre"] = cita.get("medico_nombre")
    p["hora_llamado_medico"] = None
    p["demora_facturacion_medico_seg"] = None
    p["tiempo_total_seg"] = None
    p["tiempo_total_ciclo_seg"] = None
    p["origen_atencion"] = _ORIGEN_ORACLE
    p["citest"] = citest
    p["cithor_texto"] = cita.get("cithor_texto")
    p["citdur_texto"] = cita.get("citdur_texto")
    p["aviso_blindaje"] = (
        f"Sin registro en el Llamador. Atención blindada vía Oracle (CITEST: {citest})."
    )


def _fecha_operacion_paciente(p: dict[str, Any], raw: dict[str, Any] | None) -> date | None:
    if raw:
        fo = raw.get("fecha_operacion")
        if isinstance(fo, datetime):
            return fo.date()
        if isinstance(fo, date):
            return fo
    return None


def _cita_score(p: dict[str, Any], cita: dict[str, Any]) -> float:
    ref = p.get("hora_fin_facturacion") or p.get("hora_facturacion") or p.get("hora_recepcion")
    cithor = cita.get("cithor_dt")
    if ref is None or cithor is None:
        return 0.0
    if isinstance(ref, datetime) and isinstance(cithor, datetime):
        try:
            return -abs((cithor.time().hour * 60 + cithor.time().minute) - (ref.hour * 60 + ref.minute))
        except Exception:
            return 0.0
    return 0.0


def _llamada_valida_tras_ficha(p: dict[str, Any], llamada: dict[str, Any], fo: date) -> bool:
    hora = _llamada_hora_bogota(llamada.get("fecha_llamada"))
    if hora is None or hora.date() != fo:
        return False
    rec = p.get("hora_recepcion")
    if isinstance(rec, datetime) and hora < rec:
        return False
    return True


def _llamada_valida_previo_ficha(p: dict[str, Any], llamada: dict[str, Any], fo: date) -> bool:
    """Mismo día operativo y llamado estrictamente anterior a la recepción de esta ficha."""
    hora = _llamada_hora_bogota(llamada.get("fecha_llamada"))
    if hora is None or hora.date() != fo:
        return False
    rec = p.get("hora_recepcion")
    if isinstance(rec, datetime) and hora >= rec:
        return False
    return True


def _reservar_llamada_ficha_bloqueada(
    p: dict[str, Any],
    raw: dict[str, Any] | None,
    llamadas: list[dict[str, Any]],
    used_llamadas: set[int],
) -> None:
    if not _bloqueada_por_llamador(p):
        return
    sala_id = int(raw["sala_id"]) if raw and raw.get("sala_id") is not None else None
    fo = _fecha_operacion_paciente(p, raw)
    if sala_id is None or fo is None:
        return
    hora_ficha = p.get("hora_llamado_medico")
    if not isinstance(hora_ficha, datetime):
        return
    nom = _norm_nombre(p.get("paciente_nombre"))
    best_id: int | None = None
    best_delta: float | None = None
    for ll in llamadas:
        lid = int(ll["llamada_id"])
        if lid in used_llamadas:
            continue
        if int(ll.get("sala_id") or 0) != sala_id:
            continue
        if not _llamada_valida_tras_ficha(p, ll, fo):
            continue
        if nom and _norm_nombre(ll.get("paciente_nombre")) != nom:
            continue
        h = _llamada_hora_bogota(ll.get("fecha_llamada"))
        if h is None:
            continue
        delta = abs((h - hora_ficha).total_seconds())
        if best_delta is None or delta < best_delta:
            best_delta = delta
            best_id = lid
    if best_id is not None:
        used_llamadas.add(best_id)


def _elegir_llamada_exacta(
    p: dict[str, Any],
    llamadas: list[dict[str, Any]],
    used_llamadas: set[int],
    sala_id: int | None,
    fo: date,
) -> dict[str, Any] | None:
    nom = _norm_nombre(p.get("paciente_nombre"))
    if not nom:
        return None
    candidatas: list[dict[str, Any]] = []
    for ll in llamadas:
        if int(ll["llamada_id"]) in used_llamadas:
            continue
        if sala_id is None or int(ll.get("sala_id") or 0) != sala_id:
            continue
        if not _llamada_valida_tras_ficha(p, ll, fo):
            continue
        if _norm_nombre(ll.get("paciente_nombre")) != nom:
            continue
        candidatas.append(ll)
    if not candidatas:
        return None
    candidatas.sort(key=lambda x: x["fecha_llamada"])
    return candidatas[0]


def _elegir_llamada_fuzzy(
    p: dict[str, Any],
    llamadas: list[dict[str, Any]],
    used_llamadas: set[int],
    sala_id: int | None,
    fo: date,
) -> dict[str, Any] | None:
    hits: list[dict[str, Any]] = []
    for ll in llamadas:
        if int(ll["llamada_id"]) in used_llamadas:
            continue
        if sala_id is None or int(ll.get("sala_id") or 0) != sala_id:
            continue
        if not _llamada_valida_tras_ficha(p, ll, fo):
            continue
        if not _fuzzy_seguro(p.get("paciente_nombre"), ll.get("paciente_nombre")):
            continue
        hits.append(ll)
    if len(hits) != 1:
        return None
    return hits[0]


def _elegir_llamada_previo_exacta(
    p: dict[str, Any],
    llamadas: list[dict[str, Any]],
    used_llamadas: set[int],
    fo: date,
) -> dict[str, Any] | None:
    """Prioridad 2: cruce por nombre sin exigir sala destino de la ficha (consultorio médico ≠ piso Digiturno)."""
    nom = _norm_nombre(p.get("paciente_nombre"))
    if not nom:
        return None
    candidatas: list[dict[str, Any]] = []
    for ll in llamadas:
        if int(ll["llamada_id"]) in used_llamadas:
            continue
        if not _llamada_valida_previo_ficha(p, ll, fo):
            continue
        if _norm_nombre(ll.get("paciente_nombre")) != nom:
            continue
        candidatas.append(ll)
    if not candidatas:
        return None
    candidatas.sort(key=lambda x: x["fecha_llamada"], reverse=True)
    return candidatas[0]


def _elegir_llamada_previo_fuzzy(
    p: dict[str, Any],
    llamadas: list[dict[str, Any]],
    used_llamadas: set[int],
    fo: date,
) -> dict[str, Any] | None:
    hits: list[dict[str, Any]] = []
    for ll in llamadas:
        if int(ll["llamada_id"]) in used_llamadas:
            continue
        if not _llamada_valida_previo_ficha(p, ll, fo):
            continue
        if not _fuzzy_seguro(p.get("paciente_nombre"), ll.get("paciente_nombre")):
            continue
        hits.append(ll)
    if len(hits) != 1:
        return None
    return hits[0]


def _reservar_llamada_previo_ficha_bloqueada(
    p: dict[str, Any],
    llamadas: list[dict[str, Any]],
    used_llamadas: set[int],
    raw: dict[str, Any] | None,
) -> None:
    if not p.get("llamado_previo"):
        return
    fo = _fecha_operacion_paciente(p, raw)
    if fo is None:
        return
    nom = _norm_nombre(p.get("paciente_nombre"))
    hora_ficha = p.get("hora_llamado_medico")
    for ll in llamadas:
        lid = int(ll["llamada_id"])
        if lid in used_llamadas:
            continue
        if not _llamada_valida_previo_ficha(p, ll, fo):
            continue
        if nom and _norm_nombre(ll.get("paciente_nombre")) != nom:
            continue
        h = _llamada_hora_bogota(ll.get("fecha_llamada"))
        if hora_ficha is not None and h is not None and h == hora_ficha:
            used_llamadas.add(lid)
            return


def aplicar_blindaje_trazabilidad_pacientes(
    db: Session,
    pacientes: list[dict[str, Any]],
    raw_rows: list[dict[str, Any]],
    *,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
) -> list[dict[str, Any]]:
    """
    Solo /trazabilidad/pacientes. Llamador congela primero; Oracle solo si sigue pendiente.
    """
    if not pacientes:
        return pacientes

    raw_by_turno = {int(r["turno_id"]): r for r in raw_rows if r.get("turno_id") is not None}
    out = [dict(p) for p in pacientes]

    for p in out:
        if _es_autorizaciones(p):
            p.setdefault("origen_atencion", "autorizaciones")
            continue
        _congelar_llamador_principal(p)

    llamadas = _fetch_llamadas(db, fecha_inicio, fecha_fin, sede_id)
    used_llamadas: set[int] = set()
    for p in out:
        if _es_autorizaciones(p):
            continue
        raw = raw_by_turno.get(int(p["turno_id"]))
        _reservar_llamada_ficha_bloqueada(p, raw, llamadas, used_llamadas)

    def sort_key(p: dict[str, Any]) -> tuple[Any, int]:
        raw = raw_by_turno.get(int(p["turno_id"]))
        fo = _fecha_operacion_paciente(p, raw)
        hr = p.get("hora_recepcion") or datetime.min
        return (fo or date.min, hr, int(p["turno_id"]))

    pendientes = [
        p
        for p in out
        if p.get("estado_trazabilidad") == ESTADO_PENDIENTE_MEDICO and not _es_autorizaciones(p)
    ]
    pendientes.sort(key=sort_key)

    for p in pendientes:
        raw = raw_by_turno.get(int(p["turno_id"]))
        sala_id = int(raw["sala_id"]) if raw and raw.get("sala_id") is not None else None
        fo = _fecha_operacion_paciente(p, raw)
        if fo is None:
            continue
        ll = _elegir_llamada_exacta(p, llamadas, used_llamadas, sala_id, fo)
        if ll:
            _apply_llamador_match(p, ll, _ORIGEN_LLAMADOR_AGENDA)
            used_llamadas.add(int(ll["llamada_id"]))

    for p in pendientes:
        if p.get("estado_trazabilidad") != ESTADO_PENDIENTE_MEDICO:
            continue
        raw = raw_by_turno.get(int(p["turno_id"]))
        sala_id = int(raw["sala_id"]) if raw and raw.get("sala_id") is not None else None
        fo = _fecha_operacion_paciente(p, raw)
        if fo is None:
            continue
        ll = _elegir_llamada_fuzzy(p, llamadas, used_llamadas, sala_id, fo)
        if ll:
            _apply_llamador_match(p, ll, _ORIGEN_LLAMADOR_MANUAL)
            used_llamadas.add(int(ll["llamada_id"]))

    for p in pendientes:
        if p.get("estado_trazabilidad") != ESTADO_PENDIENTE_MEDICO:
            continue
        raw = raw_by_turno.get(int(p["turno_id"]))
        fo = _fecha_operacion_paciente(p, raw)
        if fo is None:
            continue
        ll = _elegir_llamada_previo_exacta(p, llamadas, used_llamadas, fo)
        if ll:
            _apply_llamador_match_previo(p, ll, _ORIGEN_LLAMADOR_AGENDA)
            used_llamadas.add(int(ll["llamada_id"]))

    for p in pendientes:
        if p.get("estado_trazabilidad") != ESTADO_PENDIENTE_MEDICO:
            continue
        raw = raw_by_turno.get(int(p["turno_id"]))
        fo = _fecha_operacion_paciente(p, raw)
        if fo is None:
            continue
        ll = _elegir_llamada_previo_fuzzy(p, llamadas, used_llamadas, fo)
        if ll:
            _apply_llamador_match_previo(p, ll, _ORIGEN_LLAMADOR_MANUAL)
            used_llamadas.add(int(ll["llamada_id"]))

    for p in out:
        if _es_autorizaciones(p) or not p.get("llamado_previo"):
            continue
        raw = raw_by_turno.get(int(p["turno_id"]))
        _reservar_llamada_previo_ficha_bloqueada(p, llamadas, used_llamadas, raw)

    still_pending = [
        p
        for p in out
        if p.get("estado_trazabilidad") == ESTADO_PENDIENTE_MEDICO and not _es_autorizaciones(p)
    ]
    if still_pending:
        cedulas_sin_llamador = [
            c
            for p in still_pending
            if (c := _clean_cedula(p.get("cedula"))) and len(c) >= 5
        ]
        citas_map = _fetch_citas_oracle(db, cedulas_sin_llamador, fecha_inicio, fecha_fin) if cedulas_sin_llamador else {}
        used_citas: set[str] = set()
        still_pending.sort(key=sort_key)
        for p in still_pending:
            if _bloqueada_por_llamador(p):
                continue
            ced = _clean_cedula(p.get("cedula"))
            if not ced or ced not in citas_map:
                p.setdefault("origen_atencion", "pendiente")
                continue
            raw = raw_by_turno.get(int(p["turno_id"]))
            fo = _fecha_operacion_paciente(p, raw)
            if fo is None:
                continue
            disponibles = [
                c
                for c in citas_map.get(ced, [])
                if c.get("fecha_cita") == fo and str(c.get("row_id")) not in used_citas
            ]
            if not disponibles:
                p.setdefault("origen_atencion", "pendiente")
                continue
            if len(disponibles) > 1:
                disponibles.sort(key=lambda c: _cita_score(p, c), reverse=True)
            cita = disponibles[0]
            _apply_oracle_citest(p, cita)
            if p.get("origen_atencion") == _ORIGEN_ORACLE:
                used_citas.add(str(cita.get("row_id")))

    for p in out:
        if _es_autorizaciones(p):
            continue
        if p.get("estado_trazabilidad") == ESTADO_PENDIENTE_MEDICO:
            p.setdefault("origen_atencion", "pendiente")
        elif _bloqueada_por_llamador(p):
            _congelar_llamador_principal(p)

    return out