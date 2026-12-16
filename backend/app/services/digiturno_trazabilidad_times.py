"""Normalización America/Bogota y duraciones coherentes para trazabilidad."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.utils.timezone import ensure_bogota_naive, sec_between_nonneg, utc_naive_to_bogota

ESTADO_ATENDIDO_MEDICO = "ATENDIDO_MEDICO"
ESTADO_ATENDIDO_AUTORIZACIONES = "ATENDIDO_AUTORIZACIONES"
ESTADO_PENDIENTE_MEDICO = "PENDIENTE_MEDICO"

_ESTADOS_CICLO_AUTORIZACIONES_CERRADO = frozenset(
    {"FINALIZADO", "ESPERA_MEDICO"},
)


def to_bogota(
    dt: datetime | None,
    *,
    from_llamador_llamada_utc: bool = False,
) -> datetime | None:
    """Unifica hitos: Digiturno naive Colombia o LLAMADOR_LLAMADAS naive UTC."""
    if dt is None:
        return None
    if from_llamador_llamada_utc:
        return utc_naive_to_bogota(dt).replace(tzinfo=None)
    return ensure_bogota_naive(dt)


def _hora_llamado_medico_real(row: dict[str, Any]) -> datetime | None:
    """Solo turno (link /medico/call) o llamada médica vinculada — nunca citas CNCIT ni heurísticas fb."""
    ts_turno = row.get("ts_llamado_turno_bogota")
    if ts_turno is not None:
        return to_bogota(ts_turno)
    llamada_id = row.get("llamada_medica_id")
    ts_ll = row.get("ts_llamado_llamada_utc")
    if llamada_id is not None and ts_ll is not None:
        return to_bogota(ts_ll, from_llamador_llamada_utc=True)
    return None


def _hora_fin_atencion(row: dict[str, Any], hora_med: datetime | None) -> datetime | None:
    fin_t = to_bogota(row.get("hora_fin_atencion_turno"))
    if fin_t is not None:
        return fin_t
    fin_sql = to_bogota(row.get("hora_fin_atencion"))
    if fin_sql is not None:
        return fin_sql
    if row.get("llamada_medica_id") and row.get("ts_fin_llamada_utc"):
        return to_bogota(row["ts_fin_llamada_utc"], from_llamador_llamada_utc=True)
    return None


def _facturador_es_autorizaciones(row: dict[str, Any]) -> bool:
    return (str(row.get("facturador_rol") or "").strip().upper()) == "AUTORIZACIONES"


def _ciclo_autorizaciones_cerrado(row: dict[str, Any], fin_fact_eff: datetime | None) -> bool:
    if not _facturador_es_autorizaciones(row) or fin_fact_eff is None:
        return False
    estado = str(row.get("turno_estado") or "").strip().upper()
    if estado == "FINALIZADO":
        return True
    if estado in _ESTADOS_CICLO_AUTORIZACIONES_CERRADO and _hora_llamado_medico_real(row) is None:
        return True
    return False


def normalizar_trace_fila(row: dict[str, Any]) -> dict[str, Any]:
    r = dict(row)

    rec = to_bogota(r.get("hora_recepcion"))
    fac = to_bogota(r.get("hora_facturacion"))
    fin_fact = to_bogota(r.get("hora_fin_facturacion"))
    fin_fact_eff = fin_fact or fac
    ini_fact = to_bogota(r.get("hora_inicio_facturacion"))
    med = _hora_llamado_medico_real(r)
    fin_at = _hora_fin_atencion(r, med)

    r["hora_recepcion"] = rec
    r["hora_facturacion"] = fac
    r["hora_inicio_facturacion"] = ini_fact
    r["hora_fin_facturacion"] = fin_fact
    r["hora_llamado_medico"] = med
    r["hora_fin_atencion"] = fin_at

    es_aut = _facturador_es_autorizaciones(r)
    ciclo_aut_cerrado = _ciclo_autorizaciones_cerrado(r, fin_fact_eff)

    if ciclo_aut_cerrado:
        r["rol_atencion"] = "AUTORIZACIONES"
        r["flujo_rol"] = "AUTORIZACIONES"
        rec_a_fin = sec_between_nonneg(fin_fact_eff, rec)
        r["demora_recepcion_facturacion_seg"] = rec_a_fin
        r["demora_facturacion_medico_seg"] = None
        r["tiempo_atencion_facturacion_seg"] = sec_between_nonneg(fin_fact_eff, ini_fact or fac)
        r["tiempo_total_seg"] = rec_a_fin
        r["tiempo_total_ciclo_seg"] = rec_a_fin
        r["medico_id"] = None
        r["medico_nombre"] = None
        r["hora_llamado_medico"] = None
        r["estado_trazabilidad"] = ESTADO_ATENDIDO_AUTORIZACIONES
    else:
        r["rol_atencion"] = "AUTORIZACIONES" if es_aut else "FACTURACION"
        r["flujo_rol"] = r["rol_atencion"]
        r["demora_recepcion_facturacion_seg"] = sec_between_nonneg(fac, rec)
        r["demora_facturacion_medico_seg"] = sec_between_nonneg(med, fin_fact_eff)

        if fin_fact_eff is not None and fac is not None:
            r["tiempo_atencion_facturacion_seg"] = sec_between_nonneg(fin_fact_eff, fac)
        elif fin_fact_eff is not None and rec is not None:
            r["tiempo_atencion_facturacion_seg"] = sec_between_nonneg(fin_fact_eff, rec)
        else:
            r["tiempo_atencion_facturacion_seg"] = None

        total_seg = sec_between_nonneg(med, rec)
        r["tiempo_total_seg"] = total_seg
        r["tiempo_total_ciclo_seg"] = total_seg
        r["estado_trazabilidad"] = ESTADO_ATENDIDO_MEDICO if med is not None else ESTADO_PENDIENTE_MEDICO

    for k in (
        "ts_llamado_turno_bogota",
        "ts_llamado_llamada_utc",
        "ts_fin_llamada_utc",
        "llamada_medica_id",
        "hora_fin_atencion_turno",
        "fin_fact_eff",
        "turno_estado",
    ):
        r.pop(k, None)
    return r


def normalizar_trace_filas(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [normalizar_trace_fila(r) for r in rows]