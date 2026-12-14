"""Agenda diaria del médico para monitoreo Admin (solo lectura Oracle + llamadas Llamador)."""

from __future__ import annotations

import unicodedata
from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.entities import Consultorio, Llamada, Medico
from app.services.agenda_service import today_bogota
from app.services.usuario_admin_service import find_usuario_by_username, normalize_username
from app.utils.timezone import day_bounds_utc_naive, format_time_ampm_bogota_from_llamada_db

CITAS_HOY_ADMIN_SQL = """
WITH citas_unicas AS (
    SELECT
        TO_CHAR(c.cithor, 'HH24:MI:SS') AS hora,
        TRIM(p.pactid) AS pactid,
        TRIM(TO_CHAR(c.citcar)) AS citcar,
        c.citcar AS citcar_raw,
        TRIM(REPLACE(
            COALESCE(p.pacnom, '') || ' ' ||
            COALESCE(p.pacno2, '') || ' ' ||
            COALESCE(p.pacap1, '') || ' ' ||
            COALESCE(p.pacap2, ''),
        '  ', ' ')) AS nombre,
        p.pacsex,
        c.citest,
        TRIM(TO_CHAR(c.citres)) AS eps,
        TRIM(e.espnom) AS servicio,
        c.cithor,
        ROW_NUMBER() OVER (PARTITION BY c.citcar ORDER BY c.cithor ASC) AS rn
    FROM siide s
    INNER JOIN cncit c
        ON TRIM(s.idemed) = TRIM(c.citmed)
        AND TRIM(s.ideesp) = TRIM(c.citesp)
    LEFT JOIN abpac p
        ON c.citcar = p.pacide
    LEFT JOIN inesp e
        ON TRIM(TO_CHAR(c.citesp)) = TRIM(TO_CHAR(e.espcod))
    WHERE UPPER(TRIM(s.idecod)) = UPPER(TRIM(:username))
      AND TRUNC(TO_DATE(TRIM(c.citfci), 'DD/MM/RR')) = TO_DATE(:fecha_hoy, 'YYYY-MM-DD')
      AND c.citest IN ('T', 'P')
)
SELECT
    hora,
    pactid,
    citcar,
    nombre,
    pacsex,
    citest,
    eps,
    servicio
FROM citas_unicas
WHERE rn = 1
ORDER BY cithor ASC
"""


def _row_str(value: object | None) -> str | None:
    if value is None:
        return None
    return str(value).strip() or None


def _norm_name(value: str) -> str:
    s = (value or "").strip().upper()
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return " ".join(s.split())


def _fetch_citas_admin(db: Session, username: str, day) -> list[dict]:
    fecha_hoy = day.strftime("%Y-%m-%d")
    rows = db.execute(
        text(CITAS_HOY_ADMIN_SQL),
        {"username": username, "fecha_hoy": fecha_hoy},
    ).mappings()
    data: list[dict] = []
    for row in rows:
        pactid = _row_str(row.get("pactid"))
        citcar = _row_str(row.get("citcar"))
        documento = pactid
        if documento and citcar:
            documento = f"{pactid} {citcar}".strip()
        elif citcar:
            documento = citcar
        data.append(
            {
                "hora": _row_str(row.get("hora")) or "",
                "pactid": pactid,
                "citcar": citcar,
                "nombre": (_row_str(row.get("nombre")) or "").strip(),
                "pacsex": _row_str(row.get("pacsex")),
                "citest": _row_str(row.get("citest")) or "",
                "eps": _row_str(row.get("eps")),
                "servicio": _row_str(row.get("servicio")),
                "documento": documento,
            }
        )
    return data


def _llamadas_hoy_por_medico(db: Session, medico_id: int) -> list[Llamada]:
    day = today_bogota()
    start_utc, end_utc = day_bounds_utc_naive(day)
    return (
        db.query(Llamada)
        .filter(
            Llamada.medico_id == medico_id,
            Llamada.fecha_llamada >= start_utc,
            Llamada.fecha_llamada < end_utc,
        )
        .order_by(Llamada.fecha_llamada.asc())
        .all()
    )


def _match_llamado(nombre_cita: str, llamadas: list[Llamada]) -> tuple[bool, str | None]:
    key = _norm_name(nombre_cita)
    if not key:
        return False, None
    for ll in llamadas:
        call_key = _norm_name(ll.paciente_nombre or "")
        if not call_key:
            continue
        if call_key == key or key in call_key or call_key in key:
            hora = format_time_ampm_bogota_from_llamada_db(ll.fecha_llamada)
            return True, hora
    return False, None


def build_admin_agenda_hoy(
    db: Session,
    username_input: str,
    consultorio_id: int | None = None,
) -> dict:
    username_stripped = (username_input or "").strip()
    if not username_stripped:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Usuario obligatorio")

    user = find_usuario_by_username(db, normalize_username(username_stripped))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado")

    day = today_bogota()
    citas_raw = _fetch_citas_admin(db, user.username, day)

    medico_nombre = user.username
    if user.medico_id:
        medico = db.get(Medico, user.medico_id)
        if medico and medico.nombre:
            medico_nombre = medico.nombre.strip()

    consultorio_numero: str | None = None
    consultorio_descripcion: str | None = None
    if consultorio_id is not None:
        cons = db.get(Consultorio, consultorio_id)
        if cons:
            consultorio_numero = cons.numero
            consultorio_descripcion = cons.descripcion

    llamadas: list[Llamada] = []
    if user.medico_id is not None:
        llamadas = _llamadas_hoy_por_medico(db, user.medico_id)

    citas_out: list[dict] = []
    llamadas_count = 0
    for row in citas_raw:
        llamado, hora_llamado = _match_llamado(row["nombre"], llamadas)
        if llamado:
            llamadas_count += 1
        citas_out.append(
            {
                "hora": row["hora"],
                "paciente": row["nombre"],
                "documento": row.get("documento"),
                "eps": row.get("eps"),
                "servicio": row.get("servicio"),
                "estado_cita": row["citest"],
                "llamado_hoy": llamado,
                "hora_llamado": hora_llamado,
                "pactid": row.get("pactid"),
                "citcar": row.get("citcar"),
            }
        )

    total = len(citas_out)
    pendientes = sum(1 for c in citas_out if not c["llamado_hoy"])

    return {
        "fecha": day,
        "medico_nombre": medico_nombre,
        "username": user.username,
        "consultorio_numero": consultorio_numero,
        "consultorio_descripcion": consultorio_descripcion,
        "total": total,
        "llamadas_o_atendidas": llamadas_count,
        "pendientes": pendientes,
        "citas": citas_out,
    }