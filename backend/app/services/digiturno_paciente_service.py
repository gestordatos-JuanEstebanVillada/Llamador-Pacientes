"""Consultas de solo lectura en CNCIT por CITCAR (Recepción)."""

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.services.agenda_service import today_bogota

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
    TRIM(p.pacsex) AS sexo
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

    for row in rows:
        nom = (row.get("nombre_paciente") or "").strip() or None
        if nom and not nombre:
            nombre = nom
        if not tipo_documento:
            tipo_documento = (row.get("tipo_documento") or "").strip() or None
        if not sexo:
            sexo = (row.get("sexo") or "").strip() or None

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
        "eps": eps,
        "citas": citas,
        "tiene_cita_hoy": encontrado,
        "detalle_cita": citas[0] if citas else None,
    }