"""Monitoreo en vivo / histórico — solo lectura (FACTURACIÓN + AUTORIZACIONES)."""

from __future__ import annotations

from datetime import date, datetime, time
from typing import Any, Literal

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models.entities import Auditoria, DigiturnoTurno, DigiturnoVentanilla, Sala, Sede, Usuario
from app.schemas.digiturno_monitoreo import (
    MonitoreoColaEsperaOut,
    MonitoreoDiaOut,
    MonitoreoSedeSelectOut,
    MonitoreoEpisodioOut,
    MonitoreoFichaDiaOut,
    MonitoreoResumenEstadosOut,
    MonitoreoTimelineItemOut,
    MonitoreoUbicacionOut,
    MonitoreoUsuarioCardOut,
    MonitoreoUsuarioDetalleOut,
)
from app.services.digiturno_facturacion_conexion_service import (
    get_pausa_ventanilla,
    load_desconexiones_rango,
    parse_desconexiones_auditoria,
    ventanilla_esta_pausada,
)
from app.services.digiturno_operador_sesion_service import (
    get_ultima_desconexion,
    sesion_desde_para_monitoreo,
)
from app.services.digiturno_service import (
    _es_en_atencion_facturacion,
    _es_llamado_facturacion,
    _ventanilla_etiqueta,
    cola_facturacion,
    get_turno_activo_ventanilla,
)
from app.utils.digiturno_cedula import cedula_para_respuesta_api
from app.utils.timezone import (
    ensure_bogota_naive,
    now_bogota,
    sec_between_nonneg,
    today_bogota,
)

EstadoCodigo = Literal[
    "en_atencion", "cola_sin_llamar", "pausa", "disponible", "desconectado"
]

ROLES_MON = ("FACTURACION", "AUTORIZACIONES")


def _day_bounds(fecha: date) -> tuple[datetime, datetime]:
    return datetime.combine(fecha, time.min), datetime.combine(fecha, time.max)


def _nombre_usuario(u: Usuario) -> str:
    return (getattr(u, "nombre", None) or u.username or "").strip() or u.username


def _rol_corto(rol: str) -> str:
    r = (rol or "").upper()
    if r == "AUTORIZACIONES":
        return "Autorizaciones"
    return "Facturación"


def _ubicacion_linea(
    sede: str | None,
    piso: str | None,
    ventanilla: str | None,
) -> str | None:
    parts = [x for x in (sede, piso, ventanilla) if x]
    return " · ".join(parts) if parts else None


def _ubicacion_desde_ventanilla(
    vent: DigiturnoVentanilla | None,
    *,
    sede_labels: dict[int, str],
    salas: dict[int, Sala],
    vent_labels: dict[int, str],
) -> tuple[str | None, str | None, str | None, str | None]:
    if not vent:
        return None, None, None, None
    sede_nom = sede_labels.get(_sede_id_vent(vent, salas) or -1)
    sala = salas.get(vent.sala_id)
    piso = sala.nombre if sala else None
    vn = vent_labels.get(vent.id)
    linea = _ubicacion_linea(sede_nom, piso, vn)
    return sede_nom, piso, vn, linea


def _ficha_sort_ts(row: MonitoreoFichaDiaOut) -> float:
    for attr in (
        "fecha_fin_atencion",
        "fecha_inicio_atencion",
        "fecha_llamado",
        "fecha_recepcion",
    ):
        v = getattr(row, attr)
        if v is not None:
            try:
                return v.timestamp()
            except (AttributeError, TypeError, OSError):
                pass
    return 0.0


def _labels(db: Session) -> tuple[dict[int, str], dict[int, Sala], dict[int, DigiturnoVentanilla]]:
    sedes = {s.id: s.nombre for s in db.query(Sede).filter(Sede.activo == 1).all()}
    salas = {s.id: s for s in db.query(Sala).filter(Sala.activo == 1).all()}
    vents = {
        v.id: v
        for v in db.query(DigiturnoVentanilla)
        .options(joinedload(DigiturnoVentanilla.sala))
        .filter(DigiturnoVentanilla.activo == 1)
        .all()
    }
    return sedes, salas, vents


def _sede_id_vent(vent: DigiturnoVentanilla | None, salas: dict[int, Sala]) -> int | None:
    if not vent:
        return None
    sala = salas.get(vent.sala_id)
    return sala.sede_id if sala else None


def _usuarios_monitoreo(db: Session) -> list[Usuario]:
    return (
        db.query(Usuario)
        .filter(func.upper(func.trim(Usuario.rol)).in_(ROLES_MON))
        .order_by(Usuario.username.asc())
        .all()
    )


def _dt_from_payload(v: object) -> datetime | None:
    if v is None:
        return None
    if isinstance(v, datetime):
        return ensure_bogota_naive(v)
    if isinstance(v, str):
        try:
            raw = v.replace("Z", "+00:00")
            return ensure_bogota_naive(datetime.fromisoformat(raw))
        except ValueError:
            return None
    return None


def _primer_login_hoy(
    db: Session,
    user_ids: list[int],
    day_start: datetime,
    day_end: datetime,
) -> dict[int, datetime]:
    if not user_ids:
        return {}
    rows = (
        db.query(Auditoria)
        .filter(
            Auditoria.usuario_id.in_(user_ids),
            Auditoria.modulo == "AUTH",
            Auditoria.fecha >= day_start,
            Auditoria.fecha <= day_end,
            func.upper(Auditoria.accion).like("%LOGIN%"),
        )
        .order_by(Auditoria.fecha.asc())
        .all()
    )
    out: dict[int, datetime] = {}
    for r in rows:
        if r.usuario_id is None:
            continue
        uid = int(r.usuario_id)
        if uid not in out:
            dt = ensure_bogota_naive(r.fecha)
            if dt:
                out[uid] = dt
    return out


def _momento_quedo_libre(
    turnos_user: list[DigiturnoTurno],
    pausas_user: list[dict[str, Any]],
    sesion_desde: datetime | None,
    now: datetime,
) -> datetime:
    """Instante en que el operador quedó libre en la sesión operativa actual."""
    sd = ensure_bogota_naive(sesion_desde) if sesion_desde else None
    candidatos: list[datetime] = []
    if sd:
        candidatos.append(sd)
    if sd is not None:
        for t in turnos_user:
            ff = ensure_bogota_naive(t.fecha_fin_fact)
            if ff and ff >= sd:
                candidatos.append(ff)
            if (t.estado or "").upper() == "NO_PRESENTADO":
                fnp = ensure_bogota_naive(t.fecha_finalizacion)
                if fnp and fnp >= sd:
                    candidatos.append(fnp)
        for p in pausas_user:
            hf = p.get("hora_fin")
            if hf:
                dt = ensure_bogota_naive(hf)
                if dt and dt >= sd:
                    candidatos.append(dt)
    if candidatos:
        return max(candidatos)
    if sd:
        return sd
    return now


def _primera_emision_cola(
    cola_items: list[dict[str, Any]],
    *,
    desde: datetime | None = None,
) -> datetime | None:
    sd = ensure_bogota_naive(desde) if desde else None
    best: datetime | None = None
    for item in cola_items:
        dt = _dt_from_payload(item.get("fecha_recepcion"))
        if dt is None:
            continue
        if sd is not None and dt < sd:
            continue
        if best is None or dt < best:
            best = dt
    return best


def _inicio_episodio_cola_sin_llamar(libre: datetime, primera_cola: datetime | None) -> datetime:
    if primera_cola is not None:
        return max(libre, primera_cola)
    return libre


def _cola_en_espera_ventanilla(
    db: Session,
    vent: DigiturnoVentanilla,
    salas: dict[int, Sala],
) -> tuple[int, int | None, list[dict[str, Any]]]:
    """Misma fuente que GET /api/digiturno/cola/{sala_id} (Cola en vivo en /facturacion)."""
    sid = _sede_id_vent(vent, salas)
    if not sid:
        return 0, None, []
    try:
        data = cola_facturacion(db, sid, vent.sala_id, ventanilla_id=vent.id)
    except ValueError:
        return 0, None, []
    turnos = [t for t in (data.get("turnos") or []) if isinstance(t, dict)]
    n = len(turnos)
    espera_ant: int | None = None
    if turnos:
        segs: list[int] = []
        for item in turnos:
            m = item.get("minutos_espera")
            if m is not None:
                segs.append(int(m) * 60)
        if segs:
            espera_ant = max(segs)
    return n, espera_ant, turnos


def _ventanilla_usuario(
    db: Session, user_id: int, vents: dict[int, DigiturnoVentanilla]
) -> DigiturnoVentanilla | None:
    for v in vents.values():
        if v.usuario_actual_id == user_id:
            return v
    return (
        db.query(DigiturnoVentanilla)
        .filter(DigiturnoVentanilla.usuario_actual_id == user_id, DigiturnoVentanilla.activo == 1)
        .first()
    )


def _clasificar_live(
    db: Session,
    user: Usuario,
    vent: DigiturnoVentanilla | None,
    *,
    es_hoy: bool,
    now: datetime,
    salas: dict[int, Sala] | None = None,
    turnos_user: list[DigiturnoTurno] | None = None,
    pausas_user: list[dict[str, Any]] | None = None,
    sesion_desde: datetime | None = None,
) -> tuple[EstadoCodigo, str, datetime | None, str | None, str | None, int, int | None, bool]:
    if salas is None:
        _, salas, _ = _labels(db)

    cola_n = 0
    espera_ant: int | None = None
    cola_items: list[dict[str, Any]] = []
    if es_hoy and vent:
        cola_n, espera_ant, cola_items = _cola_en_espera_ventanilla(db, vent, salas)

    tu = turnos_user if turnos_user is not None else []
    pu = pausas_user if pausas_user is not None else []

    if not es_hoy or not vent:
        return ("desconectado", "Desconectado", None, None, None, 0, None, False)

    from app.services.digiturno_operador_sesion_service import presencia_debe_reiniciarse
    from app.websocket.digiturno_ventanilla_presence import digiturno_ventanilla_presence

    if not digiturno_ventanilla_presence.has_live_connection(user.id) and presencia_debe_reiniciarse(
        user.id
    ):
        return (
            "desconectado",
            "Desconectado",
            get_ultima_desconexion(user.id),
            None,
            None,
            0,
            None,
            False,
        )

    sd = sesion_desde or sesion_desde_para_monitoreo(
        user.id, ventanilla_ids=[vent.id] if vent else None
    )
    if sd is None:
        sd = now

    pausa = get_pausa_ventanilla(vent.id)
    if (pausa and pausa.usuario_id == user.id) or ventanilla_esta_pausada(vent.id):
        motivo = pausa.motivo if pausa else "Pausa"
        desde = ensure_bogota_naive(pausa.hora_inicio) if pausa else now
        return ("pausa", "En pausa", desde, motivo, None, cola_n, espera_ant, False)

    turno = get_turno_activo_ventanilla(db, vent.id)
    if turno:
        ficha = turno.codigo_ficha
        if _es_en_atencion_facturacion(turno.estado):
            desde = ensure_bogota_naive(turno.fecha_inicio_fact) or ensure_bogota_naive(
                turno.fecha_llamado_fact
            )
            return (
                "en_atencion",
                "En atención",
                desde,
                None,
                ficha,
                cola_n,
                espera_ant,
                False,
            )
        if _es_llamado_facturacion(turno.estado):
            desde = ensure_bogota_naive(turno.fecha_llamado_fact)
            return (
                "en_atencion",
                "Llamado",
                desde,
                None,
                ficha,
                cola_n,
                espera_ant,
                False,
            )

    if sd:
        pu = [
            p
            for p in pu
            if (hi := ensure_bogota_naive(p.get("hora_inicio"))) is None or hi >= ensure_bogota_naive(sd)
        ]
    libre = _momento_quedo_libre(tu, pu, sd, now)

    if cola_n > 0:
        primera = _primera_emision_cola(cola_items, desde=sd)
        desde_cola = _inicio_episodio_cola_sin_llamar(libre, primera)
        return (
            "cola_sin_llamar",
            "Con cola sin llamar",
            desde_cola,
            None,
            None,
            cola_n,
            espera_ant,
            False,
        )

    return ("disponible", "Disponible", libre, None, None, cola_n, espera_ant, False)


def _contadores_dia(turnos: list[DigiturnoTurno], user_id: int) -> tuple[int, int, int]:
    mine = [t for t in turnos if t.facturador_id == user_id]
    llamadas = sum(1 for t in mine if t.fecha_llamado_fact)
    fin = sum(1 for t in mine if t.fecha_fin_fact)
    np = sum(1 for t in mine if (t.estado or "").upper() == "NO_PRESENTADO")
    return llamadas, fin, np


def monitoreo_dia(db: Session, fecha: date) -> MonitoreoDiaOut:
    hoy = today_bogota()
    es_hoy = fecha == hoy
    now = now_bogota()
    day_start, day_end = _day_bounds(fecha)
    sede_labels, salas, vents = _labels(db)
    vent_labels = {vid: _ventanilla_etiqueta(v) or str(vid) for vid, v in vents.items()}

    users = _usuarios_monitoreo(db)
    user_ids = {u.id for u in users}

    turnos_dia = (
        db.query(DigiturnoTurno)
        .options(joinedload(DigiturnoTurno.ventanilla), joinedload(DigiturnoTurno.letra))
        .filter(DigiturnoTurno.fecha_operacion == fecha)
        .all()
    )
    fact_ids = {t.facturador_id for t in turnos_dia if t.facturador_id}
    roles_map = {}
    if fact_ids:
        roles_map = {
            u.id: (u.rol or "").upper()
            for u in db.query(Usuario).filter(Usuario.id.in_(fact_ids)).all()
        }
    turnos_dia = [
        t
        for t in turnos_dia
        if not t.facturador_id
        or roles_map.get(t.facturador_id, "") in ROLES_MON
    ]

    active_ids = {t.facturador_id for t in turnos_dia if t.facturador_id}
    users_show = [u for u in users if u.activo == 1 or u.id in active_ids]

    audit_pausa = load_desconexiones_rango(db, day_start, day_end, rol_operador=None)
    pausas_ok = len(audit_pausa) > 0 or es_hoy
    _, pausas_by_user = parse_desconexiones_auditoria(audit_pausa, vent_labels, sede_labels)

    turnos_by_user: dict[int, list[DigiturnoTurno]] = {}
    for t in turnos_dia:
        if t.facturador_id:
            turnos_by_user.setdefault(int(t.facturador_id), []).append(t)

    cards: list[MonitoreoUsuarioCardOut] = []
    resumen = MonitoreoResumenEstadosOut()

    for u in users_show:
        vent = _ventanilla_usuario(db, u.id, vents) if es_hoy else None
        if not vent and not es_hoy:
            for t in turnos_dia:
                if t.facturador_id == u.id and t.ventanilla_id:
                    vent = vents.get(t.ventanilla_id)
                    if vent:
                        break

        cod, estado, desde, pausa_mot, ficha, cola_n, espera_ant, comp = _clasificar_live(
            db,
            u,
            vent,
            es_hoy=es_hoy,
            now=now,
            salas=salas,
            turnos_user=turnos_by_user.get(u.id, []),
            pausas_user=pausas_by_user.get(u.id, []),
            sesion_desde=sesion_desde_para_monitoreo(
                u.id, ventanilla_ids=[vent.id] if vent else None
            ),
        )
        if not es_hoy:
            if any(t.facturador_id == u.id for t in turnos_dia):
                cod, estado = "disponible", "Sin sesión en vivo (histórico)"
            else:
                cod, estado = "desconectado", "Sin actividad registrada"

        llam, fin, np = _contadores_dia(turnos_dia, u.id)
        sede_nom = piso = vent_nom = None
        ubicaciones: list[MonitoreoUbicacionOut] = []
        if vent:
            sede_nom = sede_labels.get(_sede_id_vent(vent, salas) or -1)
            sala = salas.get(vent.sala_id)
            piso = sala.nombre if sala else None
            vent_nom = vent_labels.get(vent.id)
            ubicaciones.append(
                MonitoreoUbicacionOut(
                    sede_id=_sede_id_vent(vent, salas),
                    sede_nombre=sede_nom,
                    sala_id=vent.sala_id,
                    piso_sala_nombre=piso,
                    ventanilla_id=vent.id,
                    ventanilla_nombre=vent_nom,
                )
            )

        resumen_field = {
            "en_atencion": "en_atencion",
            "cola_sin_llamar": "cola_sin_llamar",
            "pausa": "pausa",
            "disponible": "disponible",
            "desconectado": "desconectado",
        }[cod]
        setattr(resumen, resumen_field, getattr(resumen, resumen_field) + 1)

        resumen_txt = _ubicacion_linea(sede_nom, piso, vent_nom) or "—"
        ultima_desc = get_ultima_desconexion(u.id) if cod == "desconectado" else None
        cards.append(
            MonitoreoUsuarioCardOut(
                usuario_id=u.id,
                username=u.username,
                nombre_completo=_nombre_usuario(u),
                rol=u.rol,
                rol_corto=_rol_corto(u.rol),
                estado=estado,
                estado_codigo=cod,
                estado_desde=desde,
                pausa_motivo=pausa_mot,
                ficha_actual=ficha,
                fichas_en_cola=cola_n,
                espera_mas_antigua_seg=espera_ant,
                cola_compartida=comp,
                sede_nombre=sede_nom,
                piso_sala_nombre=piso,
                ventanilla_nombre=vent_nom,
                ventanilla_resumen=resumen_txt,
                ubicaciones_dia=ubicaciones,
                llamadas_dia=llam,
                finalizadas_dia=fin,
                no_asistio_dia=np,
                ultima_conexion=ultima_desc,
            )
        )

    cards.sort(key=lambda c: (c.username or "").upper())

    sedes_out = [
        MonitoreoSedeSelectOut(sede_id=sid, sede_nombre=nom)
        for sid, nom in sorted(sede_labels.items(), key=lambda x: x[1])
    ]

    return MonitoreoDiaOut(
        fecha=fecha,
        es_hoy=es_hoy,
        server_now=now,
        resumen_estados=resumen,
        usuarios=cards,
        sedes_disponibles=sedes_out,
        pausas_historicas_disponibles=pausas_ok,
    )


def monitoreo_usuario_detalle(db: Session, usuario_id: int, fecha: date) -> MonitoreoUsuarioDetalleOut | None:
    user = db.query(Usuario).filter(Usuario.id == usuario_id).first()
    if not user or (user.rol or "").upper() not in ROLES_MON:
        return None

    hoy = today_bogota()
    es_hoy = fecha == hoy
    now = now_bogota()
    day_start, day_end = _day_bounds(fecha)
    sede_labels, salas, vents = _labels(db)
    vent_labels = {vid: _ventanilla_etiqueta(v) or str(vid) for vid, v in vents.items()}

    turnos = (
        db.query(DigiturnoTurno)
        .options(joinedload(DigiturnoTurno.ventanilla), joinedload(DigiturnoTurno.letra))
        .filter(DigiturnoTurno.fecha_operacion == fecha, DigiturnoTurno.facturador_id == user.id)
        .order_by(DigiturnoTurno.fecha_recepcion.asc())
        .all()
    )

    audit_rows_pre = load_desconexiones_rango(db, day_start, day_end, rol_operador=user.rol)
    _, pausas_by_user_det = parse_desconexiones_auditoria(
        audit_rows_pre, vent_labels, sede_labels
    )
    vent = _ventanilla_usuario(db, user.id, vents) if es_hoy else None
    cod, estado, desde, pausa_mot, ficha_act, cola_n, _, _ = _clasificar_live(
        db,
        user,
        vent,
        es_hoy=es_hoy,
        now=now,
        salas=salas,
        turnos_user=turnos,
        pausas_user=pausas_by_user_det.get(user.id, []),
        sesion_desde=sesion_desde_para_monitoreo(
            user.id, ventanilla_ids=[vent.id] if vent else None
        ),
    )

    activo = get_turno_activo_ventanilla(db, vent.id) if vent and es_hoy else None
    ficha_actual_out = None
    fichas_out: list[MonitoreoFichaDiaOut] = []
    for t in turnos:
        sala = salas.get(t.sala_id)
        sede_t = sede_labels.get(t.sede_id)
        piso_t = sala.nombre if sala else None
        vn_t = vent_labels.get(t.ventanilla_id) if t.ventanilla_id else None
        row = MonitoreoFichaDiaOut(
            turno_id=t.id,
            codigo_ficha=t.codigo_ficha,
            paciente_cedula=cedula_para_respuesta_api(t.paciente_cedula),
            paciente_nombre=t.paciente_nombre,
            sede_nombre=sede_t,
            piso_sala_nombre=piso_t,
            ventanilla_nombre=vn_t,
            ubicacion_linea=_ubicacion_linea(sede_t, piso_t, vn_t),
            fecha_recepcion=ensure_bogota_naive(t.fecha_recepcion),
            fecha_llamado=ensure_bogota_naive(t.fecha_llamado_fact),
            fecha_inicio_atencion=ensure_bogota_naive(t.fecha_inicio_fact),
            fecha_fin_atencion=ensure_bogota_naive(t.fecha_fin_fact),
            duracion_atencion_seg=sec_between_nonneg(t.fecha_fin_fact, t.fecha_inicio_fact),
            estado=(t.estado or ""),
            es_actual=activo is not None and activo.id == t.id,
        )
        fichas_out.append(row)
        if row.es_actual:
            ficha_actual_out = row

    fichas_out.sort(key=_ficha_sort_ts, reverse=True)

    cola_out: list[MonitoreoColaEsperaOut] = []
    if vent and es_hoy:
        _, _, cola_items = _cola_en_espera_ventanilla(db, vent, salas)
        sede_c, piso_c, vn_c, linea_c = _ubicacion_desde_ventanilla(
            vent, sede_labels=sede_labels, salas=salas, vent_labels=vent_labels
        )
        for item in cola_items:
            m = item.get("minutos_espera")
            cola_out.append(
                MonitoreoColaEsperaOut(
                    codigo_ficha=str(item.get("codigo_ficha") or ""),
                    paciente_cedula=cedula_para_respuesta_api(
                        str(item.get("paciente_cedula") or "") or None
                    ),
                    fecha_recepcion=item.get("fecha_recepcion"),
                    espera_seg=int(m) * 60 if m is not None else None,
                    sede_nombre=sede_c,
                    piso_sala_nombre=piso_c,
                    ventanilla_nombre=vn_c,
                    ubicacion_linea=linea_c,
                    prioridad_nombre=item.get("prioridad_nombre"),
                )
            )

    ubic_actual_linea: str | None = None
    ubicaciones: list[MonitoreoUbicacionOut] = []
    recorrido = None
    cambio_ubic = False
    if vent:
        sede_nom, piso, vn, ubic_actual_linea = _ubicacion_desde_ventanilla(
            vent, sede_labels=sede_labels, salas=salas, vent_labels=vent_labels
        )
        ubicaciones.append(
            MonitoreoUbicacionOut(
                sede_id=_sede_id_vent(vent, salas),
                sede_nombre=sede_nom,
                sala_id=vent.sala_id,
                piso_sala_nombre=piso,
                ventanilla_id=vent.id,
                ventanilla_nombre=vn,
            )
        )
        recorrido = ubic_actual_linea

    vistos_vent: set[int] = set()
    for t in turnos:
        if t.ventanilla_id and t.ventanilla_id not in vistos_vent:
            vistos_vent.add(t.ventanilla_id)
    if len(vistos_vent) > 1:
        cambio_ubic = True
        tramos: list[str] = []
        for vid in sorted(vistos_vent):
            vobj = vents.get(vid)
            if vobj:
                _, _, _vn_t, ln = _ubicacion_desde_ventanilla(
                    vobj, sede_labels=sede_labels, salas=salas, vent_labels=vent_labels
                )
                if ln:
                    tramos.append(ln)
        if tramos:
            recorrido = " → ".join(tramos)

    timeline: list[MonitoreoTimelineItemOut] = []
    auth_rows = (
        db.query(Auditoria)
        .filter(
            Auditoria.usuario_id == user.id,
            Auditoria.modulo == "AUTH",
            Auditoria.fecha >= day_start,
            Auditoria.fecha <= day_end,
        )
        .order_by(Auditoria.fecha.asc())
        .all()
    )
    for ar in auth_rows:
        timeline.append(
            MonitoreoTimelineItemOut(
                instante=ensure_bogota_naive(ar.fecha) or ar.fecha,
                tipo="auth",
                titulo=ar.accion,
                detalle=ar.detalles,
                ubicacion_linea=ubic_actual_linea,
            )
        )

    sesion_rows = (
        db.query(Auditoria)
        .filter(
            Auditoria.usuario_id == user.id,
            Auditoria.modulo == "DIGITURNO",
            Auditoria.accion.in_(("SESION_OPERADOR_INICIO", "SESION_OPERADOR_FIN")),
            Auditoria.fecha >= day_start,
            Auditoria.fecha <= day_end,
        )
        .order_by(Auditoria.fecha.asc())
        .all()
    )
    for sr in sesion_rows:
        titulo = (
            "Conexión (apertura ventanilla)"
            if sr.accion == "SESION_OPERADOR_INICIO"
            else "Desconexión"
        )
        timeline.append(
            MonitoreoTimelineItemOut(
                instante=ensure_bogota_naive(sr.fecha) or sr.fecha,
                tipo="sesion",
                titulo=titulo,
                detalle=sr.detalles,
                ubicacion_linea=ubic_actual_linea,
            )
        )

    audit_rows = audit_rows_pre
    by_user = pausas_by_user_det
    for p in by_user.get(user.id, []):
        hi = p.get("hora_inicio")
        vid = p.get("ventanilla_id")
        vent_p = vents.get(int(vid)) if vid else None
        sede_p, piso_p, vn_p, linea_p = _ubicacion_desde_ventanilla(
            vent_p,
            sede_labels=sede_labels,
            salas=salas,
            vent_labels=vent_labels,
        )
        if not linea_p and p.get("sede"):
            linea_p = _ubicacion_linea(p.get("sede"), None, p.get("ventanilla"))
        timeline.append(
            MonitoreoTimelineItemOut(
                instante=ensure_bogota_naive(hi) or hi,
                tipo="pausa",
                titulo=f"Pausa: {p.get('motivo') or '—'}",
                detalle=None,
                duracion_seg=p.get("duracion_seg"),
                sede_nombre=sede_p or p.get("sede"),
                piso_sala_nombre=piso_p,
                ventanilla_nombre=vn_p or p.get("ventanilla"),
                ubicacion_linea=linea_p,
            )
        )

    timeline.sort(key=lambda x: x.instante, reverse=True)

    llam, fin, np = _contadores_dia(turnos, user.id)
    tiempo_pausa = sum(int(p.get("duracion_seg") or 0) for p in by_user.get(user.id, []))

    kpis: dict[str, int | float | None] = {
        "fichas_llamadas": llam,
        "finalizadas": fin,
        "no_asistio": np,
        "en_cola_ahora": cola_n if es_hoy else 0,
        "promedio_atencion_seg": (
            int(
                sum(sec_between_nonneg(t.fecha_fin_fact, t.fecha_inicio_fact) or 0 for t in turnos)
                / max(1, sum(1 for t in turnos if t.fecha_fin_fact))
            )
            if any(t.fecha_fin_fact for t in turnos)
            else None
        ),
        "tiempo_pausa_seg": tiempo_pausa,
        "tiempo_sin_llamar_con_cola_seg": None,
        "desconexiones_count": 0,
    }

    return MonitoreoUsuarioDetalleOut(
        fecha=fecha,
        es_hoy=es_hoy,
        server_now=now,
        usuario_id=user.id,
        username=user.username,
        nombre_completo=_nombre_usuario(user),
        rol=user.rol,
        estado=estado,
        estado_codigo=cod,
        estado_desde=desde,
        ubicaciones_dia=ubicaciones,
        ubicacion_actual=ubic_actual_linea,
        ubicacion_recorrido=recorrido,
        cambio_ubicacion=cambio_ubic,
        kpis=kpis,
        ficha_actual=ficha_actual_out,
        fichas_dia=fichas_out,
        cola_actual=cola_out,
        timeline=timeline,
        episodios_sin_llamar=[],
        pausas_historicas_disponibles=len(audit_rows) > 0 or es_hoy,
        auth_historial_disponible=len(auth_rows) > 0,
    )