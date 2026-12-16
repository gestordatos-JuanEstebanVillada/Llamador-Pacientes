"""Promedio por especialidad — Digiturno + citas CNCIT/INESP (misma lógica que Consultar cédula)."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.entities import DigiturnoTurno
from app.services.digiturno_paciente_service import (
    _clean_cedula,
    fetch_citas_cncit_por_cedulas_rango,
    fetch_inesp_catalogo,
)
from app.utils.timezone import (
    day_bounds_bogota_naive_inclusive,
    ensure_bogota_naive,
    sec_between_nonneg,
    today_bogota,
)

_SIN_IDEESP = ""
_SIN_NOMBRE = "Sin especialidad asociada (Particular / Sin cita)"


def _parse_fechas(fecha_inicio: date | None, fecha_fin: date | None) -> tuple[date, date]:
    today = today_bogota()
    ini = fecha_inicio or today
    fin = fecha_fin or today
    if fin < ini:
        ini, fin = fin, ini
    return ini, fin


def _daterange(ini: date, fin: date) -> list[date]:
    days: list[date] = []
    cur = ini
    while cur <= fin:
        days.append(cur)
        cur += timedelta(days=1)
    return days


def _esp_key(ideesp: str, nombre: str) -> tuple[str, str]:
    code = (ideesp or "").strip()
    name = (nombre or "").strip() or _SIN_NOMBRE
    if not code:
        return _SIN_IDEESP, _SIN_NOMBRE
    return code, name


def _resolve_especialidad(
    cedula: str,
    target: date,
    cita_index: dict[str, list[dict[str, Any]]],
    rango_ini: date,
    rango_fin: date,
) -> tuple[str, str]:
    norm = _clean_cedula(cedula)
    rows = cita_index.get(norm, [])
    if not rows:
        return _SIN_IDEESP, _SIN_NOMBRE

    def _cithor_key(r: dict[str, Any]) -> Any:
        return r.get("cithor") or datetime.min

    same_day = [r for r in rows if r["fecha_cita"] == target]
    if same_day:
        pick = min(same_day, key=_cithor_key)
        return _esp_key(pick.get("codigo_especialidad"), pick.get("especialidad_nombre"))

    in_range = [r for r in rows if rango_ini <= r["fecha_cita"] <= rango_fin]
    if in_range:
        pick = min(in_range, key=lambda r: (abs((r["fecha_cita"] - target).days), _cithor_key(r)))
        cod = pick.get("codigo_especialidad") or ""
        nom = pick.get("especialidad_nombre") or ""
        if not str(nom).strip() and not str(cod).strip():
            return _SIN_IDEESP, _SIN_NOMBRE
        return _esp_key(cod, nom)

    return _SIN_IDEESP, _SIN_NOMBRE


class _Agg:
    __slots__ = (
        "ideesp",
        "especialidad",
        "fichas",
        "llamados_ventanilla",
        "llamados_medico",
        "espera_secs",
        "by_day",
    )

    def __init__(self, ideesp: str, especialidad: str) -> None:
        self.ideesp = ideesp
        self.especialidad = especialidad
        self.fichas = 0
        self.llamados_ventanilla = 0
        self.llamados_medico = 0
        self.espera_secs: list[int] = []
        self.by_day: dict[str, dict[str, int]] = defaultdict(lambda: {"fichas": 0, "llamados": 0})


def _load_turnos_actividad(
    db: Session,
    ini: date,
    fin: date,
    sede_id: int | None,
) -> list[DigiturnoTurno]:
    start_ts, end_ts = day_bounds_bogota_naive_inclusive(ini, fin)
    q = db.query(DigiturnoTurno)
    if sede_id is not None:
        q = q.filter(DigiturnoTurno.sede_id == int(sede_id))
    q = q.filter(
        or_(
            (DigiturnoTurno.fecha_operacion >= ini) & (DigiturnoTurno.fecha_operacion <= fin),
            DigiturnoTurno.fecha_llamado_fact.between(start_ts, end_ts),
            DigiturnoTurno.fecha_llamado_medico.between(start_ts, end_ts),
        )
    )
    return q.all()


def _event_day(dt: datetime | None) -> date | None:
    n = ensure_bogota_naive(dt)
    if n is None:
        return None
    return n.date()


def _match_filtro_especialidad(
    ideesp: str,
    nombre: str,
    filtro: str | None,
) -> bool:
    if not filtro or not str(filtro).strip():
        return True
    raw = str(filtro).strip().lower()
    if raw == ideesp.strip().lower():
        return True
    return raw in nombre.strip().lower()


def promedio_especialidad(
    db: Session,
    *,
    fecha_inicio: date | None = None,
    fecha_fin: date | None = None,
    sede_id: int | None = None,
    especialidad: str | None = None,
) -> dict[str, Any]:
    ini, fin = _parse_fechas(fecha_inicio, fecha_fin)
    dias_lista = _daterange(ini, fin)
    dias_rango = max(1, len(dias_lista))

    turnos = _load_turnos_actividad(db, ini, fin, sede_id)
    cedulas: set[str] = set()
    pair_keys: set[tuple[str, date]] = set()

    for t in turnos:
        ced = _clean_cedula(t.paciente_cedula or "")
        if not ced:
            continue
        cedulas.add(ced)
        if ini <= t.fecha_operacion <= fin:
            pair_keys.add((ced, t.fecha_operacion))
        d_f = _event_day(t.fecha_llamado_fact)
        if d_f and ini <= d_f <= fin:
            pair_keys.add((ced, d_f))
        d_m = _event_day(t.fecha_llamado_medico)
        if d_m and ini <= d_m <= fin:
            pair_keys.add((ced, d_m))

    cita_index = fetch_citas_cncit_por_cedulas_rango(db, list(cedulas), ini, fin)

    esp_cache: dict[tuple[str, date], tuple[str, str]] = {}

    def esp_for(cedula: str, day: date) -> tuple[str, str]:
        ck = (cedula, day)
        if ck not in esp_cache:
            esp_cache[ck] = _resolve_especialidad(cedula, day, cita_index, ini, fin)
        return esp_cache[ck]

    aggs: dict[tuple[str, str], _Agg] = {}
    evolucion: dict[str, dict[str, int]] = {d.isoformat(): {"fichas": 0, "llamados": 0} for d in dias_lista}
    dias_con_actividad: set[date] = set()

    def get_agg(ide: str, nom: str) -> _Agg:
        k = (ide, nom)
        if k not in aggs:
            aggs[k] = _Agg(ide, nom)
        return aggs[k]

    for t in turnos:
        ced = _clean_cedula(t.paciente_cedula or "")
        if not ced:
            continue

        if ini <= t.fecha_operacion <= fin:
            ide, nom = esp_for(ced, t.fecha_operacion)
            if _match_filtro_especialidad(ide, nom, especialidad):
                a = get_agg(ide, nom)
                a.fichas += 1
                fk = t.fecha_operacion.isoformat()
                a.by_day[fk]["fichas"] += 1
                evolucion[fk]["fichas"] += 1
                dias_con_actividad.add(t.fecha_operacion)
                if t.fecha_recepcion and t.fecha_llamado_fact:
                    sec = sec_between_nonneg(t.fecha_llamado_fact, t.fecha_recepcion)
                    if sec is not None:
                        a.espera_secs.append(sec)

        d_f = _event_day(t.fecha_llamado_fact)
        if d_f and ini <= d_f <= fin:
            ide, nom = esp_for(ced, d_f)
            if _match_filtro_especialidad(ide, nom, especialidad):
                a = get_agg(ide, nom)
                a.llamados_ventanilla += 1
                fk = d_f.isoformat()
                a.by_day[fk]["llamados"] += 1
                evolucion[fk]["llamados"] += 1
                dias_con_actividad.add(d_f)

        d_m = _event_day(t.fecha_llamado_medico)
        if d_m and ini <= d_m <= fin:
            ide, nom = esp_for(ced, d_m)
            if _match_filtro_especialidad(ide, nom, especialidad):
                a = get_agg(ide, nom)
                a.llamados_medico += 1
                fk = d_m.isoformat()
                a.by_day[fk]["llamados"] += 1
                evolucion[fk]["llamados"] += 1
                dias_con_actividad.add(d_m)

    # Recontar fichas globales respetando filtro (llamados ya filtrados arriba; fichas también)
    total_fichas = sum(a.fichas for a in aggs.values())
    total_llamados_v = sum(a.llamados_ventanilla for a in aggs.values())
    total_llamados_m = sum(a.llamados_medico for a in aggs.values())
    total_llamados = total_llamados_v + total_llamados_m
    dias_operacion = max(1, len(dias_con_actividad))

    filas: list[dict[str, Any]] = []
    for a in aggs.values():
        tot_ll = a.llamados_ventanilla + a.llamados_medico
        tot_f = a.fichas
        if tot_f == 0 and tot_ll == 0:
            continue
        prom_espera = None
        if a.espera_secs:
            prom_espera = round((sum(a.espera_secs) / len(a.espera_secs)) / 60.0, 2)
        pct = round((tot_f / total_fichas) * 100, 2) if total_fichas else 0.0
        detalle = [
            {
                "fecha": d.isoformat(),
                "fichas": a.by_day[d.isoformat()]["fichas"],
                "llamados": a.by_day[d.isoformat()]["llamados"],
            }
            for d in dias_lista
        ]
        filas.append(
            {
                "ideesp": a.ideesp,
                "especialidad": a.especialidad,
                "total_fichas": tot_f,
                "total_llamados": tot_ll,
                "llamados_ventanilla": a.llamados_ventanilla,
                "llamados_medico": a.llamados_medico,
                "promedio_fichas_dia": round(tot_f / dias_rango, 2),
                "promedio_llamados_dia": round(tot_ll / dias_rango, 2),
                "promedio_fichas_dia_activo": round(tot_f / dias_operacion, 2),
                "promedio_espera_min": prom_espera,
                "porcentaje_participacion": pct,
                "detalle_diario": detalle,
            }
        )

    filas.sort(key=lambda x: (-int(x["total_fichas"]), -int(x["total_llamados"]), x["especialidad"]))

    top = filas[0] if filas else None
    catalogo = fetch_inesp_catalogo(db)
    if not any(x["ideesp"] == _SIN_IDEESP for x in catalogo):
        catalogo = [{"ideesp": _SIN_IDEESP, "especialidad": _SIN_NOMBRE}, *catalogo]

    return {
        "fecha_inicio": ini,
        "fecha_fin": fin,
        "sede_id": sede_id,
        "kpis": {
            "total_fichas": total_fichas,
            "total_llamados": total_llamados,
            "llamados_ventanilla": total_llamados_v,
            "llamados_medico": total_llamados_m,
            "promedio_fichas_dia": round(total_fichas / dias_rango, 2),
            "promedio_llamados_dia": round(total_llamados / dias_rango, 2),
            "dias_rango": dias_rango,
            "dias_con_operacion": len(dias_con_actividad),
            "especialidad_top_nombre": top["especialidad"] if top else None,
            "especialidad_top_ideesp": top["ideesp"] if top else None,
            "especialidad_top_promedio_fichas_dia": top["promedio_fichas_dia"] if top else None,
        },
        "especialidades": filas,
        "evolucion_diaria": [
            {"fecha": d.isoformat(), "fichas": evolucion[d.isoformat()]["fichas"], "llamados": evolucion[d.isoformat()]["llamados"]}
            for d in dias_lista
        ],
        "catalogo_especialidades": catalogo,
    }