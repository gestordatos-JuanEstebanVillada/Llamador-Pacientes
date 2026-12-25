"""Consultas de solo lectura en CNCIT por CITCAR (Recepción)."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

from app.services.agenda_service import today_bogota
from zoneinfo import ZoneInfo

BOGOTA = ZoneInfo("America/Bogota")

_CITEAD_NOMBRES: dict[str, str] = {
    "01": "Pereira",
    "03": "Cartago",
    "04": "Dosquebradas",
}

_CEDULAS_BATCH = 500

# Misma lógica de fecha que agenda_service (Consulta externa / médico):
# TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) + respaldo por texto DD/MM/YY del día.
_CITAS_CNCIT_POR_CITCAR_SQL = """
SELECT
    TO_CHAR(c.cithor, 'HH24:MI:SS') AS hora_24,
    TO_CHAR(c.cithor, 'HH12:MI AM') AS hora_12,
    TRIM(c.citfci) AS fecha_cita,
    c.citest AS estado_cita,
    TRIM(c.citmed) AS codigo_medico,
    TRIM(c.citesp) AS codigo_especialidad,
    TRIM(m.mednom) AS medico_nombre,
    TRIM(e.espnom) AS especialidad_nombre,
    TRIM(TO_CHAR(c.citres)) AS citres,
    TRIM(p.pactid) AS tipo_documento,
    TRIM(REGEXP_REPLACE(
        COALESCE(p.pacnom, '') || ' ' ||
        COALESCE(p.pacno2, '') || ' ' ||
        COALESCE(p.pacap1, '') || ' ' ||
        COALESCE(p.pacap2, ''),
        '[[:space:]]+', ' '
    )) AS nombre_paciente,
    TRIM(p.pacsex) AS sexo,
    p.pacnac AS pacnac_val,
    TRIM(TO_CHAR(c.citead)) AS citead_raw
FROM cncit c
LEFT JOIN abpac p ON TRIM(c.citcar) = TRIM(p.pacide)
LEFT JOIN inmed m ON TRIM(TO_CHAR(c.citmed)) = TRIM(TO_CHAR(m.medcod))
LEFT JOIN inesp e ON TRIM(TO_CHAR(c.citesp)) = TRIM(TO_CHAR(e.espcod))
WHERE (
        TRIM(c.citcar) = :cedula
     OR REPLACE(TRIM(TO_CHAR(c.citcar)), ' ', '') = :cedula
  )
  AND (
        TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) = TO_DATE(:fecha_hoy, 'YYYY-MM-DD')
     OR TRIM(c.citfci) = :fecha_citfci_txt
  )
  AND c.citest IN ('T', 'P')
ORDER BY c.cithor ASC
FETCH FIRST 10 ROWS ONLY
"""


def _clean_cedula(cedula: str) -> str:
    return (cedula or "").strip().replace(" ", "")


def _hoy_bogota() -> date:
    return datetime.now(BOGOTA).date()


def _parse_pacnac(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    raw = str(value).strip()
    if not raw or raw in ("00000000", "000000", "0"):
        return None
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 8:
        try:
            y, m, d = int(digits[0:4]), int(digits[4:6]), int(digits[6:8])
            if 1900 <= y <= 2100:
                return date(y, m, d)
        except ValueError:
            pass
        try:
            d, m, y = int(digits[0:2]), int(digits[2:4]), int(digits[4:8])
            if y < 100:
                y += 1900 if y >= 30 else 2000
            return date(y, m, d)
        except ValueError:
            pass
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(raw[:10], fmt).date()
        except ValueError:
            continue
    return None


def _edad_anios(nacimiento: date | None, hoy: date | None = None) -> int | None:
    if nacimiento is None:
        return None
    ref = hoy or _hoy_bogota()
    if nacimiento > ref:
        return None
    return ref.year - nacimiento.year - ((ref.month, ref.day) < (nacimiento.month, nacimiento.day))


def _mapear_citead(codigo: Any) -> tuple[str | None, str | None]:
    raw = str(codigo or "").strip()
    if not raw:
        return None, None
    norm = raw.zfill(2) if raw.isdigit() else raw
    nombre = _CITEAD_NOMBRES.get(norm)
    if not nombre:
        nombre = f"Sede {norm}"
    return norm, nombre


# Mismo JOIN CNCIT + INESP que consultar cédula; varias cédulas y rango de fechas de cita.
_CITAS_CNCIT_LOTE_RANGO_SQL = """
SELECT
    REPLACE(TRIM(TO_CHAR(c.citcar)), ' ', '') AS cedula_norm,
    TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) AS fecha_cita,
    TRIM(c.citesp) AS codigo_especialidad,
    TRIM(e.espnom) AS especialidad_nombre,
    c.cithor AS cithor
FROM cncit c
LEFT JOIN inesp e ON TRIM(TO_CHAR(c.citesp)) = TRIM(TO_CHAR(e.espcod))
WHERE c.citest IN ('T', 'P')
  AND TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) >= TO_DATE(:fecha_ini, 'YYYY-MM-DD')
  AND TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) <= TO_DATE(:fecha_fin, 'YYYY-MM-DD')
  AND REPLACE(TRIM(TO_CHAR(c.citcar)), ' ', '') IN :cedulas
ORDER BY c.cithor ASC
"""

_INESP_CATALOGO_SQL = """
SELECT TRIM(TO_CHAR(espcod)) AS espcod, TRIM(espnom) AS espnom
FROM inesp
WHERE espcod IS NOT NULL
ORDER BY espnom ASC
"""


def fetch_inesp_catalogo(db: Session) -> list[dict[str, str]]:
    """Catálogo INESP en memoria (solo SELECT)."""
    rows = db.execute(text(_INESP_CATALOGO_SQL)).mappings().all()
    out: list[dict[str, str]] = []
    for r in rows:
        cod = str(r.get("espcod") or "").strip()
        nom = str(r.get("espnom") or "").strip()
        if cod or nom:
            out.append({"ideesp": cod, "especialidad": nom or cod})
    return out


def fetch_citas_cncit_por_cedulas_rango(
    db: Session,
    cedulas: list[str],
    fecha_ini: date,
    fecha_fin: date,
) -> dict[str, list[dict[str, Any]]]:
    """
    Citas CNCIT por lote de documentos (máx. 500 por query Oracle).
    Devuelve mapa cedula_norm → filas ordenadas por hora.
    """
    norm_set = {_clean_cedula(c) for c in cedulas if _clean_cedula(c)}
    if not norm_set:
        return {}
    norms = sorted(norm_set)
    stmt = text(_CITAS_CNCIT_LOTE_RANGO_SQL).bindparams(bindparam("cedulas", expanding=True))
    index: dict[str, list[dict[str, Any]]] = {n: [] for n in norms}
    params_base = {
        "fecha_ini": fecha_ini.strftime("%Y-%m-%d"),
        "fecha_fin": fecha_fin.strftime("%Y-%m-%d"),
    }
    for offset in range(0, len(norms), _CEDULAS_BATCH):
        chunk = norms[offset : offset + _CEDULAS_BATCH]
        rows = db.execute(stmt, {**params_base, "cedulas": chunk}).mappings().all()
        for row in rows:
            cn = str(row.get("cedula_norm") or "").strip()
            if not cn:
                continue
            fc_raw = row.get("fecha_cita")
            if isinstance(fc_raw, datetime):
                fc = fc_raw.date()
            elif isinstance(fc_raw, date):
                fc = fc_raw
            else:
                continue
            index.setdefault(cn, []).append(
                {
                    "fecha_cita": fc,
                    "codigo_especialidad": str(row.get("codigo_especialidad") or "").strip(),
                    "especialidad_nombre": str(row.get("especialidad_nombre") or "").strip(),
                    "cithor": row.get("cithor"),
                }
            )
    return index


def consultar_paciente_por_cedula(db: Session, cedula: str) -> dict:
    """Citas del día en CNCIT por CITCAR, con datos de paciente vía LEFT JOIN ABPAC."""
    cedula_limpia = _clean_cedula(cedula)
    cedula_out = (cedula or "").strip()
    day = today_bogota()
    fecha_hoy = day.strftime("%Y-%m-%d")
    fecha_citfci_txt = day.strftime("%d/%m/%y")

    rows = (
        db.execute(
            text(_CITAS_CNCIT_POR_CITCAR_SQL),
            {
                "cedula": cedula_limpia,
                "fecha_hoy": fecha_hoy,
                "fecha_citfci_txt": fecha_citfci_txt,
            },
        )
        .mappings()
        .all()
    )

    citas: list[dict] = []
    nombre: str | None = None
    tipo_documento: str | None = None
    sexo: str | None = None
    eps: str | None = None
    fecha_nacimiento: str | None = None
    edad: int | None = None
    hoy = _hoy_bogota()

    for row in rows:
        nom = (row.get("nombre_paciente") or "").strip() or None
        if nom and not nombre:
            nombre = nom
        if not tipo_documento:
            tipo_documento = (row.get("tipo_documento") or "").strip() or None
        if not sexo:
            sexo = (row.get("sexo") or "").strip() or None
        if fecha_nacimiento is None:
            nac = _parse_pacnac(row.get("pacnac_val"))
            if nac:
                fecha_nacimiento = nac.isoformat()
                edad = _edad_anios(nac, hoy)

        hora_12 = (row.get("hora_12") or "").strip()
        hora_24 = (row.get("hora_24") or "").strip()
        hora_display = hora_12 or hora_24

        medico = (row.get("codigo_medico") or "").strip() or None
        especialidad = (row.get("codigo_especialidad") or "").strip() or None
        medico_nombre = (row.get("medico_nombre") or "").strip() or None
        especialidad_nombre = (row.get("especialidad_nombre") or "").strip() or None
        estado = (row.get("estado_cita") or "").strip() or None
        citres = (row.get("citres") or "").strip() or None
        if citres and not eps:
            eps = citres

        sede_codigo, sede_nombre = _mapear_citead(row.get("citead_raw"))

        citas.append(
            {
                "hora": hora_display,
                "estado": estado,
                "medico": medico,
                "especialidad": especialidad,
                "medico_nombre": medico_nombre,
                "especialidad_nombre": especialidad_nombre,
                "citres": citres,
                "fecha": (row.get("fecha_cita") or "").strip(),
                "servicio": especialidad,
                "sede_codigo": sede_codigo,
                "sede_nombre": sede_nombre,
            }
        )

    encontrado = len(citas) > 0
    return {
        "encontrado": encontrado,
        "cedula": cedula_out or cedula_limpia,
        "tipo_documento": tipo_documento,
        "paciente_nombre": nombre,
        "nombre_completo": nombre,
        "sexo": sexo,
        "fecha_nacimiento": fecha_nacimiento,
        "edad": edad,
        "eps": eps,
        "citas": citas,
        "tiene_cita_hoy": encontrado,
        "detalle_cita": citas[0] if citas else None,
    }