"""Trazabilidad Digiturno (solo SELECT)."""

from __future__ import annotations

from datetime import date
from math import ceil
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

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
WITH fb AS (
    SELECT turno_id, fecha_llamada, medico_id FROM (
        SELECT
            t2.ID AS turno_id,
            ll2.FECHA_LLAMADA AS fecha_llamada,
            ll2.MEDICO_ID AS medico_id,
            ROW_NUMBER() OVER (PARTITION BY t2.ID ORDER BY ll2.FECHA_LLAMADA ASC) AS rn
        FROM DIGITURNO_TURNOS t2
        INNER JOIN LLAMADOR_LLAMADAS ll2
            ON TRUNC(ll2.FECHA_LLAMADA) = t2.FECHA_OPERACION
            AND ll2.FECHA_LLAMADA >= t2.FECHA_RECEPCION
        WHERE t2.LLAMADA_MEDICA_ID IS NULL
          AND (
            UPPER(TRIM(ll2.PACIENTE_NOMBRE)) = UPPER(TRIM(NVL(t2.PACIENTE_NOMBRE, '')))
            OR EXISTS (
                SELECT 1 FROM CNCIT c
                WHERE REPLACE(TRIM(c.CITCAR), ' ', '') = REPLACE(TRIM(t2.PACIENTE_CEDULA), ' ', '')
                  AND TRUNC(TO_DATE(TRIM(c.CITFCI), 'DD/MM/RR')) = t2.FECHA_OPERACION
            )
          )
    )
    WHERE rn = 1
),
trace AS (
    SELECT
        t.ID AS turno_id,
        t.CODIGO_FICHA AS ficha,
        t.PACIENTE_NOMBRE AS paciente_nombre,
        t.PACIENTE_CEDULA AS cedula,
        t.SEDE_ID AS sede_id,
        s.NOMBRE AS sede_nombre,
        t.FECHA_OPERACION AS fecha_operacion,
        t.FECHA_RECEPCION AS hora_recepcion,
        t.FECHA_LLAMADO_FACT AS hora_facturacion,
        COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT) AS fin_fact_eff,
        COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA) AS hora_llamado_medico,
        t.FECHA_INICIO_FACT AS hora_inicio_facturacion,
        t.FECHA_FIN_FACT AS hora_fin_facturacion,
        COALESCE(ll.FECHA_FINALIZACION, t.FECHA_FINALIZACION) AS hora_fin_atencion,
        sal.NOMBRE AS sala_nombre,
        let.LETRA AS letra,
        let.NOMBRE_EPS AS eps_nombre,
        pri.NOMBRE AS prioridad_nombre,
        v.NUMERO AS ventanilla_numero,
        ur.USERNAME AS recepcionista_usuario,
        uf.USERNAME AS facturador_usuario,
        con.NUMERO AS consultorio_numero,
        COALESCE(t.MEDICO_ID, ll.MEDICO_ID, fb.MEDICO_ID) AS medico_id,
        m.NOMBRE AS medico_nombre,
        CASE
            WHEN COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA) IS NOT NULL
            THEN 'ATENDIDO_MEDICO'
            ELSE 'PENDIENTE_MEDICO'
        END AS estado_trazabilidad,
        CASE WHEN t.FECHA_LLAMADO_FACT IS NOT NULL AND t.FECHA_RECEPCION IS NOT NULL
            THEN CAST({_sec_between("t.FECHA_LLAMADO_FACT", "t.FECHA_RECEPCION")} AS NUMBER) END
            AS demora_recepcion_facturacion_seg,
        CASE WHEN COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA) IS NOT NULL
            AND COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT) IS NOT NULL
            THEN CAST({_sec_between(
    "COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA)",
    "COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT)",
)} AS NUMBER) END AS demora_facturacion_medico_seg,
        CASE WHEN COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA) IS NOT NULL
            AND t.FECHA_RECEPCION IS NOT NULL
            THEN CAST({_sec_between(
    "COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA)",
    "t.FECHA_RECEPCION",
)} AS NUMBER) END AS tiempo_total_seg,
        CASE WHEN COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT) IS NOT NULL
            AND t.FECHA_LLAMADO_FACT IS NOT NULL
            THEN CAST({_sec_between(
    "COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT)",
    "t.FECHA_LLAMADO_FACT",
)} AS NUMBER)
            WHEN COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT) IS NOT NULL
            AND t.FECHA_RECEPCION IS NOT NULL
            THEN CAST({_sec_between(
    "COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT)",
    "t.FECHA_RECEPCION",
)} AS NUMBER) END AS tiempo_atencion_facturacion_seg,
        CASE WHEN t.FECHA_RECEPCION IS NOT NULL
            AND COALESCE(
                t.FECHA_FINALIZACION,
                ll.FECHA_FINALIZACION,
                COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA),
                COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT),
                t.FECHA_LLAMADO_FACT
            ) IS NOT NULL
            THEN CAST({_sec_between(
    "COALESCE(t.FECHA_FINALIZACION, ll.FECHA_FINALIZACION, "
    "COALESCE(t.FECHA_LLAMADO_MEDICO, ll.FECHA_LLAMADA, fb.FECHA_LLAMADA), "
    "COALESCE(t.FECHA_FIN_FACT, t.FECHA_LLAMADO_FACT), t.FECHA_LLAMADO_FACT)",
    "t.FECHA_RECEPCION",
)} AS NUMBER) END AS tiempo_total_ciclo_seg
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
    LEFT JOIN fb ON fb.turno_id = t.ID
    LEFT JOIN LLAMADOR_MEDICOS m
        ON m.ID = COALESCE(t.MEDICO_ID, ll.MEDICO_ID, fb.MEDICO_ID)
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
    }


def trazabilidad_resumen(
    db: Session,
    fecha_inicio: date,
    fecha_fin: date,
    sede_id: int | None,
) -> dict[str, Any]:
    params = _params(fecha_inicio, fecha_fin, sede_id)
    kpi_sql = f"""
    {_BASE_CTE}
    SELECT
        COUNT(*) AS total_fichas,
        SUM(CASE WHEN estado_trazabilidad = 'ATENDIDO_MEDICO' THEN 1 ELSE 0 END) AS total_medico,
        AVG(demora_recepcion_facturacion_seg) AS prom_rf,
        AVG(CASE WHEN estado_trazabilidad = 'ATENDIDO_MEDICO' THEN demora_facturacion_medico_seg END) AS prom_fm,
        AVG(CASE WHEN estado_trazabilidad = 'ATENDIDO_MEDICO' THEN tiempo_total_seg END) AS prom_total
    FROM trace
    """
    kpi = db.execute(text(kpi_sql), params).mappings().first() or {}

    por_dia_sql = f"""
    {_BASE_CTE}
    SELECT
        fecha_operacion AS fecha,
        COUNT(*) AS pacientes,
        AVG(demora_recepcion_facturacion_seg) AS prom_rf,
        AVG(CASE WHEN estado_trazabilidad = 'ATENDIDO_MEDICO' THEN demora_facturacion_medico_seg END) AS prom_fm,
        AVG(CASE WHEN estado_trazabilidad = 'ATENDIDO_MEDICO' THEN tiempo_total_seg END) AS prom_total
    FROM trace
    GROUP BY fecha_operacion
    ORDER BY fecha_operacion
    """
    por_dia = [
        {
            "fecha": r["fecha"],
            "pacientes": int(r["pacientes"] or 0),
            "promedio_recepcion_facturacion_seg": _f(r.get("prom_rf")),
            "promedio_facturacion_medico_seg": _f(r.get("prom_fm")),
            "promedio_total_seg": _f(r.get("prom_total")),
        }
        for r in db.execute(text(por_dia_sql), params).mappings().all()
    ]

    por_medico_sql = f"""
    {_BASE_CTE}
    SELECT
        medico_id,
        NVL(medico_nombre, 'Sin médico') AS medico_nombre,
        MAX(sede_nombre) AS sede_nombre,
        COUNT(*) AS pacientes_llamados,
        AVG(demora_facturacion_medico_seg) AS prom_espera,
        MIN(demora_facturacion_medico_seg) AS min_espera,
        MAX(demora_facturacion_medico_seg) AS max_espera
    FROM trace
    WHERE estado_trazabilidad = 'ATENDIDO_MEDICO'
      AND medico_id IS NOT NULL
    GROUP BY medico_id, NVL(medico_nombre, 'Sin médico')
    ORDER BY prom_espera DESC NULLS LAST, pacientes_llamados DESC
    """
    med_rows = db.execute(text(por_medico_sql), params).mappings().all()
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
        idemed_map = fetch_idemed_by_usernames(db, list(username_by_medico.values()))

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
            "total_fichas_emitidas": int(kpi.get("total_fichas") or 0),
            "total_llamados_medico": int(kpi.get("total_medico") or 0),
            "promedio_recepcion_facturacion_seg": _f(kpi.get("prom_rf")),
            "promedio_facturacion_medico_seg": _f(kpi.get("prom_fm")),
            "promedio_total_seg": _f(kpi.get("prom_total")),
        },
        "por_dia": por_dia,
        "por_medico": por_medico,
    }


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
) -> dict[str, Any]:
    params = _params(fecha_inicio, fecha_fin, sede_id)
    params["medico_id"] = medico_id
    params["search"] = f"%{(search or '').strip().upper()}%" if search and search.strip() else None

    estado_filter = ""
    if estado == "ATENDIDO_MEDICO":
        estado_filter = "AND estado_trazabilidad = 'ATENDIDO_MEDICO'"
    elif estado == "PENDIENTE_MEDICO":
        estado_filter = "AND estado_trazabilidad = 'PENDIENTE_MEDICO'"

    medico_filter = "AND (:medico_id IS NULL OR medico_id = :medico_id)"
    search_filter = """
    AND (
        :search IS NULL
        OR UPPER(ficha) LIKE :search
        OR UPPER(NVL(paciente_nombre, '')) LIKE :search
        OR UPPER(cedula) LIKE :search
    )
    """

    count_sql = f"""
    {_BASE_CTE}
    SELECT COUNT(*) AS total FROM trace
    WHERE 1=1
    {medico_filter}
    {estado_filter}
    {search_filter}
    """
    total = int(db.execute(text(count_sql), params).scalar() or 0)
    total_pages = max(1, ceil(total / page_size) if page_size else 1)
    safe_page = min(max(1, page), total_pages)
    offset = (safe_page - 1) * page_size
    params["off"] = offset
    params["lim"] = page_size

    data_sql = f"""
    {_BASE_CTE}
    SELECT
        turno_id, ficha, paciente_nombre, cedula, sede_nombre,
        sala_nombre, letra, eps_nombre, prioridad_nombre,
        ventanilla_numero, recepcionista_usuario, facturador_usuario,
        consultorio_numero,
        hora_recepcion, hora_facturacion, hora_inicio_facturacion,
        hora_fin_facturacion, hora_fin_atencion, hora_llamado_medico,
        demora_recepcion_facturacion_seg, tiempo_atencion_facturacion_seg,
        demora_facturacion_medico_seg, tiempo_total_seg, tiempo_total_ciclo_seg,
        medico_id, medico_nombre, estado_trazabilidad
    FROM trace
    WHERE 1=1
    {medico_filter}
    {estado_filter}
    {search_filter}
    ORDER BY hora_recepcion DESC NULLS LAST, turno_id DESC
    OFFSET :off ROWS FETCH NEXT :lim ROWS ONLY
    """
    rows = db.execute(text(data_sql), params).mappings().all()
    usernames: set[str] = set()
    for r in rows:
        for key in ("recepcionista_usuario", "facturador_usuario"):
            u = r.get(key)
            if u and str(u).strip():
                usernames.add(str(u).strip())
    idemed_map = fetch_idemed_by_usernames(db, list(usernames)) if usernames else {}
    data = [_paciente_row_from_db(r, idemed_map) for r in rows]
    return {
        "page": safe_page,
        "page_size": page_size,
        "total_records": total,
        "total_pages": total_pages,
        "data": data,
    }