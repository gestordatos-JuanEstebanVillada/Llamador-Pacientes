import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.deps import (
    get_current_user,
    require_admin,
    require_admin_panel,
    require_autorizaciones,
    require_digiturno_catalog_write,
    require_digiturno_read,
    require_facturacion,
    require_facturacion_or_recepcion,
    require_pantalla_panel,
    require_recepcion,
)
from app.services import pantalla_service as pant_svc
from app.schemas.common import PantallaModoUpdate, PantallaOut
from app.database import get_db
from app.models.entities import DigiturnoVentanilla, Usuario
from app.schemas.common import MessageOut
from app.schemas.digiturno import (
    EstadisticasDigiturnoOut,
    LetraBase,
    LetraDeleteOut,
    LetraOut,
    LetraUpdate,
    PacienteConsultaOut,
    PantallaDigiturnoEstadoOut,
    PrioridadBase,
    PrioridadDeleteOut,
    PrioridadOut,
    PrioridadUpdate,
    TurnoCreate,
    TurnoLlamarBody,
    FacturacionEstadoConexionBody,
    FacturacionEstadoConexionOut,
    FacturacionPagehideBody,
    FacturacionReattachBody,
    TurnoOut,
    AsignacionVentanillasOut,
    AsignacionVentanillasResumenOut,
    ColaFacturacionOut,
    DestinosReasignacionOut,
    LiberarAtrapadosOut,
    TurnoReasignarDestino,
    TurnoReasignarLetra,
    VentanillaLetrasBody,
    TurnoReasignarVentanilla,
    VentanillaBase,
    VentanillaUpdate,
    VentanillaOut,
    VentanillaLlamadoAutomaticoUpdate,
    VentanillaAutoResetConfigOut,
    VentanillaAutoResetConfigUpdate,
    RecepcionPuestoBase,
    RecepcionPuestoUpdate,
    RecepcionPuestoOut,
    AsignacionRecepcionesOut,
    RecepcionOperativaOut,
    RecepcionLetrasDisponiblesOut,
)
from app.services.digiturno_service import (
    TurnoActivoEnVentanillaError,
    TurnoReservadoOtraVentanillaError,
)
from app.services.audit_service import registrar_auditoria
from app.services import digiturno_auditoria_detalle as aud_det
from app.services.digiturno_paciente_service import consultar_paciente_por_cedula
from app.services import recepcion_usuarios_config_service as ruc_svc
from app.schemas.recepcion_usuarios_config import RecepcionMiConfigOut
from app.services import digiturno_service as svc
from app.services import digiturno_recepcion_puesto as recep_svc
from app.services.digiturno_produccion_facturacion_service import produccion_facturacion
from app.services import digiturno_produccion_autorizaciones_service as prod_aut_svc
from app.schemas.digiturno_produccion_aut import MiProduccionAutorizacionesOut
from app.services import digiturno_facturacion_conexion_service as fac_conexion_svc
from app.schemas.digiturno_produccion import ProduccionFacturacionOut
from app.utils.timezone import today_bogota
from app.services.digiturno_ventanilla_kind import display_puesto_nombre
from app.websocket.manager import sala_manager
from app.websocket.monitoreo_hub import notify_monitoreo_actualizado
from app.schemas.digiturno_monitoreo import MonitoreoDiaOut, MonitoreoUsuarioDetalleOut
from app.services import digiturno_monitoreo_service as monitoreo_svc

router = APIRouter(prefix="/api/digiturno", tags=["digiturno"])
logger = logging.getLogger(__name__)


async def _auditar_digiturno_operacion(
    db: Session,
    user: Usuario,
    accion: str,
    detalle: str,
) -> None:
    try:
        await registrar_auditoria(db, user, "DIGITURNO", accion, detalle)
        db.commit()
    except Exception:
        logger.exception(
            "Fallo al registrar auditoría DIGITURNO accion=%s usuario=%s",
            accion,
            user.username,
        )

_ORIGEN_REASIGN_RECEPCION = "recepcion"
_ORIGEN_REASIGN_FACTURACION = "facturacion"


def _resolve_origen_reasign_destino(user: Usuario, turno_estado: str) -> str:
    if user.rol == "RECEPCION":
        return _ORIGEN_REASIGN_RECEPCION
    if user.rol in ("FACTURACION", "AUTORIZACIONES"):
        return _ORIGEN_REASIGN_FACTURACION
    if svc.es_estado_reasignable_desde_recepcion(turno_estado):
        return _ORIGEN_REASIGN_RECEPCION
    return _ORIGEN_REASIGN_FACTURACION


def _turno_out(turno, *, db: Session | None = None) -> TurnoOut:
    if isinstance(turno, dict):
        return TurnoOut(**turno)
    data = svc.turno_to_dict(turno)
    if db is not None and not data.get("sala_nombre"):
        from app.models.entities import Sala

        sala = db.query(Sala).filter(Sala.id == turno.sala_id).first()
        data["sala_nombre"] = sala.nombre if sala else ""
    return TurnoOut(**data)


async def _notify_cola(
    sala_id: int,
    *,
    sede_id: int | None = None,
    db: Session | None = None,
    action: str | None = None,
    codigo_ficha: str | None = None,
) -> None:
    if sede_id is None and db is not None:
        from app.models.entities import Sala

        sede_id = db.query(Sala.sede_id).filter(Sala.id == sala_id).scalar()
    payload = svc.cola_actualizada_payload(
        sala_id, sede_id=int(sede_id) if sede_id is not None else None, action=action, codigo_ficha=codigo_ficha
    )
    await sala_manager.send_digiturno_sala(sala_id, payload)
    try:
        await notify_monitoreo_actualizado()
    except Exception:
        logger.exception("notify_monitoreo_actualizado falló")


async def _notify_llamado(turno, db: Session) -> None:
    payload = svc.build_llamado_ws_payload(turno, db)
    sala_id = payload.pop("sala_id")
    await sala_manager.send_to_screens(sala_id, payload)


def _merge_ventanilla_llamado_automatico(db: Session, ventanilla_id: int, data: dict) -> dict:
    vent = db.query(DigiturnoVentanilla).filter(DigiturnoVentanilla.id == ventanilla_id).first()
    if vent:
        data["llamado_automatico"] = bool(int(vent.llamado_automatico or 0))
        data["tiempo_espera_segundos"] = int(vent.tiempo_espera_segundos or 15)
    return data


async def _notify_ventanilla_config(db: Session, vent: DigiturnoVentanilla) -> None:
    from app.services.digiturno_ventanilla_notify import notify_ventanilla_config_por_ids

    await notify_ventanilla_config_por_ids(db, [vent.id])


async def _ensure_daily_auto_reset_y_notificar(db: Session) -> None:
    from app.services import digiturno_auto_reset_service as auto_reset_svc
    from app.services.digiturno_ventanilla_notify import notify_ventanilla_config_por_ids

    ids = auto_reset_svc.ensure_daily_auto_reset(db)
    if ids:
        await notify_ventanilla_config_por_ids(db, ids)


async def _notify_ventanilla_relevada(
    db: Session,
    vent: DigiturnoVentanilla,
    *,
    user: Usuario,
    usuario_saliente_id: int | None,
) -> None:
    from app.models.entities import Sala

    sede_id = db.query(Sala.sede_id).filter(Sala.id == vent.sala_id).scalar()
    payload = svc.ventanilla_relevada_ws_payload(
        vent,
        sede_id=int(sede_id) if sede_id else None,
        usuario_saliente_id=usuario_saliente_id,
        usuario_entrante_id=user.id,
        usuario_entrante_username=user.username or "",
        usuario_entrante_nombre=user.username,
    )
    await sala_manager.send_digiturno_sala(vent.sala_id, payload)
    await _notify_cola(vent.sala_id, db=db, sede_id=int(sede_id) if sede_id else None, action="ventanilla_relevada")


def _http_409_turno_activo(exc: TurnoActivoEnVentanillaError) -> HTTPException:
    turno_dict = None
    if exc.turno:
        turno_dict = svc.turno_to_dict(exc.turno)
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "message": str(exc),
            "turno_activo": turno_dict,
        },
    )


# --- Catálogos ---


@router.get("/prioridades", response_model=list[PrioridadOut])
def get_prioridades(
    solo_activas: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_read),
):
    return svc.list_prioridades(db, solo_activas)


@router.post("/prioridades", response_model=PrioridadOut, status_code=status.HTTP_201_CREATED)
async def post_prioridad(
    body: PrioridadBase,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    row = svc.create_prioridad(db, body.nombre, body.nivel_prioridad, body.activo)
    await registrar_auditoria(
        db, user, "DIGITURNO", "CREAR_PRIORIDAD", f"Prioridad «{row.nombre}» (id {row.id})"
    )
    db.commit()
    return row


async def _patch_prioridad_handler(
    prioridad_id: int,
    body: PrioridadUpdate,
    db: Session,
    user: Usuario,
) -> PrioridadOut:
    fields = body.model_dump(exclude_unset=True)
    if not fields:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")
    try:
        row = svc.update_prioridad(db, prioridad_id, **fields)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not row:
        raise HTTPException(status_code=404, detail="Prioridad no encontrada")
    await registrar_auditoria(
        db, user, "DIGITURNO", "EDITAR_PRIORIDAD", f"Prioridad id {prioridad_id} actualizada"
    )
    db.commit()
    return row


@router.put("/prioridades/{prioridad_id}", response_model=PrioridadOut)
async def put_prioridad(
    prioridad_id: int,
    body: PrioridadUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_prioridad_handler(prioridad_id, body, db, user)


@router.patch("/prioridades/{prioridad_id}", response_model=PrioridadOut)
async def patch_prioridad(
    prioridad_id: int,
    body: PrioridadUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_prioridad_handler(prioridad_id, body, db, user)


async def _delete_prioridad_handler(
    prioridad_id: int, db: Session, user: Usuario
) -> PrioridadDeleteOut:
    try:
        row = svc.delete_prioridad(db, prioridad_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not row:
        raise HTTPException(status_code=404, detail="Prioridad no encontrada")
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "ELIMINAR_PRIORIDAD",
        f"Prioridad «{row.nombre}» id {prioridad_id}",
    )
    db.commit()
    return PrioridadDeleteOut(ok=True, id=prioridad_id)


@router.delete("/prioridades/{prioridad_id}", response_model=PrioridadDeleteOut)
async def delete_prioridad(
    prioridad_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _delete_prioridad_handler(prioridad_id, db, user)


@router.post("/admin/prioridades", response_model=PrioridadOut, status_code=status.HTTP_201_CREATED)
async def post_admin_prioridad(
    body: PrioridadBase,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await post_prioridad(body, db, user)


@router.put("/admin/prioridades/{prioridad_id}", response_model=PrioridadOut)
async def put_admin_prioridad(
    prioridad_id: int,
    body: PrioridadUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_prioridad_handler(prioridad_id, body, db, user)


@router.patch("/admin/prioridades/{prioridad_id}", response_model=PrioridadOut)
async def patch_admin_prioridad(
    prioridad_id: int,
    body: PrioridadUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_prioridad_handler(prioridad_id, body, db, user)


@router.delete("/admin/prioridades/{prioridad_id}", response_model=PrioridadDeleteOut)
async def delete_admin_prioridad(
    prioridad_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _delete_prioridad_handler(prioridad_id, db, user)


@router.get("/letras", response_model=list[LetraOut])
def get_letras(
    sede_id: int | None = Query(None),
    solo_activas: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_read),
):
    return svc.list_letras(db, sede_id, solo_activas)


@router.post("/letras", response_model=LetraOut, status_code=status.HTTP_201_CREATED)
async def post_letra(
    body: LetraBase,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        row = svc.create_letra(db, body.letra, body.nombre_eps, body.activo)
    except ValueError as exc:
        code = 409 if "existe" in str(exc).lower() else 400
        raise HTTPException(status_code=code, detail=str(exc)) from exc
    await registrar_auditoria(
        db, user, "DIGITURNO", "CREAR_LETRA", f"Letra global {row.letra} ({row.nombre_eps})"
    )
    db.commit()
    items = svc.list_letras(db, None, None)
    for item in items:
        if item["id"] == row.id:
            return item
    return LetraOut(
        id=row.id,
        sede_id=row.sede_id,
        letra=row.letra,
        nombre_eps=row.nombre_eps,
        activo=bool(row.activo),
        fecha_creacion=row.fecha_creacion,
    )


async def _patch_letra_handler(
    letra_id: int,
    body: LetraUpdate,
    db: Session,
    user: Usuario,
) -> LetraOut:
    fields = body.model_dump(exclude_unset=True)
    if not fields:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")
    try:
        row = svc.update_letra(db, letra_id, **fields)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not row:
        raise HTTPException(status_code=404, detail="Letra no encontrada")
    await registrar_auditoria(db, user, "DIGITURNO", "EDITAR_LETRA", f"Letra id {letra_id}")
    db.commit()
    return svc.letra_out_dict(db, row)


@router.put("/letras/{letra_id}", response_model=LetraOut)
async def put_letra(
    letra_id: int,
    body: LetraUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_letra_handler(letra_id, body, db, user)


@router.patch("/letras/{letra_id}", response_model=LetraOut)
async def patch_letra(
    letra_id: int,
    body: LetraUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_letra_handler(letra_id, body, db, user)


@router.delete("/letras/{letra_id}", response_model=LetraDeleteOut)
async def delete_letra_route(
    letra_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _delete_letra_handler(letra_id, db, user)


@router.get("/admin/letras", response_model=list[LetraOut])
def get_admin_letras(
    solo_activas: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_catalog_write),
):
    return svc.list_letras(db, None, solo_activas)


@router.post("/admin/letras", response_model=LetraOut, status_code=status.HTTP_201_CREATED)
async def post_admin_letra(
    body: LetraBase,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await post_letra(body, db, user)


@router.put("/admin/letras/{letra_id}", response_model=LetraOut)
async def put_admin_letra(
    letra_id: int,
    body: LetraUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_letra_handler(letra_id, body, db, user)


@router.patch("/admin/letras/{letra_id}", response_model=LetraOut)
async def patch_admin_letra(
    letra_id: int,
    body: LetraUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _patch_letra_handler(letra_id, body, db, user)


async def _delete_letra_handler(letra_id: int, db: Session, user: Usuario) -> LetraDeleteOut:
    try:
        row = svc.delete_letra(db, letra_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not row:
        raise HTTPException(status_code=404, detail="Letra no encontrada")
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "ELIMINAR_LETRA",
        f"Letra {row.letra} ({row.nombre_eps}) id {letra_id}",
    )
    db.commit()
    return LetraDeleteOut(ok=True, id=letra_id)


@router.delete("/admin/letras/{letra_id}", response_model=LetraDeleteOut)
async def delete_admin_letra(
    letra_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    return await _delete_letra_handler(letra_id, db, user)


def _set_no_cache_headers(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"


@router.get("/ventanillas", response_model=list[VentanillaOut])
async def get_ventanillas(
    response: Response,
    sala_id: int | None = Query(None),
    sede_id: int | None = Query(None),
    solo_activas: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_read),
):
    from app.services.digiturno_ventanilla_notify import notify_tras_liberar_usuario

    _set_no_cache_headers(response)
    await _ensure_daily_auto_reset_y_notificar(db)
    liberadas = svc.purge_stale_ventanilla_occupations(db)
    if liberadas:
        await notify_tras_liberar_usuario(db, liberadas)
    return svc.list_ventanillas(db, sala_id, sede_id, solo_activas)


@router.post("/ventanillas", response_model=VentanillaOut, status_code=status.HTTP_201_CREATED)
async def post_ventanilla(
    body: VentanillaBase,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        row = svc.create_ventanilla(db, body.sala_id, body.numero, body.descripcion, body.activo)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    await registrar_auditoria(
        db, user, "DIGITURNO", "CREAR_VENTANILLA", f"Ventanilla {row.numero} sala {row.sala_id}"
    )
    db.commit()
    return VentanillaOut(
        id=row.id,
        sala_id=row.sala_id,
        numero=row.numero,
        descripcion=row.descripcion,
        activo=bool(row.activo),
        fecha_creacion=row.fecha_creacion,
    )


@router.put("/ventanillas/{ventanilla_id}", response_model=VentanillaOut)
async def put_ventanilla(
    ventanilla_id: int,
    body: VentanillaUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        row = svc.update_ventanilla(
            db,
            ventanilla_id,
            sala_id=body.sala_id,
            numero=body.numero,
            descripcion=body.descripcion,
            activo=body.activo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if not row:
        raise HTTPException(status_code=404, detail="Ventanilla no encontrada")
    await registrar_auditoria(db, user, "DIGITURNO", "EDITAR_VENTANILLA", f"Ventanilla id {ventanilla_id}")
    db.commit()
    return VentanillaOut(
        id=row.id,
        sala_id=row.sala_id,
        numero=row.numero,
        descripcion=row.descripcion,
        activo=bool(row.activo),
        fecha_creacion=row.fecha_creacion,
    )


@router.delete("/ventanillas/{ventanilla_id}", response_model=MessageOut)
async def delete_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        if not svc.delete_ventanilla(db, ventanilla_id):
            raise HTTPException(status_code=404, detail="Ventanilla no encontrada")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    await registrar_auditoria(db, user, "DIGITURNO", "ELIMINAR_VENTANILLA", f"Ventanilla id {ventanilla_id}")
    db.commit()
    return MessageOut(message="Ventanilla eliminada")


# --- Recepción ---


@router.get("/paciente/{cedula}", response_model=PacienteConsultaOut)
def get_paciente_cedula(
    cedula: str,
    response: Response,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_read),
):
    _set_no_cache_headers(response)
    data = consultar_paciente_por_cedula(db, cedula)
    return PacienteConsultaOut(**data)


@router.post("/turnos", response_model=TurnoOut, status_code=status.HTTP_201_CREATED)
async def post_turno(
    body: TurnoCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    pedir_cedula = ruc_svc.effective_pedir_cedula(user)
    cedula_raw = (body.paciente_cedula or "").strip()
    if pedir_cedula and not cedula_raw:
        raise HTTPException(status_code=400, detail="Ingrese la cédula del paciente")
    try:
        ruc_svc.assert_sede_sala_permitida(
            user, sede_id=body.sede_id, sala_id=body.sala_id
        )
    except HTTPException:
        raise
    nombre_paciente = (body.paciente_nombre or "").strip() or None
    if not cedula_raw:
        nombre_paciente = None
    try:
        turno = svc.emitir_turno(
            db,
            sede_id=body.sede_id,
            sala_id=body.sala_id,
            letra_id=body.letra_id,
            prioridad_id=body.prioridad_id,
            tiene_tiempo_limite=body.tiene_tiempo_limite,
            paciente_cedula=cedula_raw,
            paciente_nombre=nombre_paciente,
            observaciones=body.observaciones,
            recepcionista_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "EMITIR_FICHA",
        aud_det.detalle_emitir_ficha(
            db,
            turno,
            sede_id=body.sede_id,
            sala_id=body.sala_id,
        ),
    )
    db.commit()
    await _notify_cola(
        body.sala_id,
        sede_id=body.sede_id,
        action="nueva_ficha",
        codigo_ficha=turno.codigo_ficha,
    )
    return _turno_out(turno, db=db)


@router.patch("/turnos/{turno_id}/reasignar-letra", response_model=TurnoOut)
async def patch_reasignar_letra(
    turno_id: int,
    body: TurnoReasignarLetra,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    try:
        turno, codigo_anterior = svc.reasignar_letra_turno(
            db,
            turno_id,
            nueva_letra_id=body.nueva_letra_id,
            nueva_prioridad_id=body.nueva_prioridad_id,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    detalle = (
        f"Ficha {codigo_anterior} reasignada a {turno.codigo_ficha} "
        f"(Cédula: {turno.paciente_cedula})"
    )
    if body.motivo:
        detalle += f" — {body.motivo}"
    await registrar_auditoria(db, user, "DIGITURNO", "REASIGNAR_LETRA", detalle)
    db.commit()
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.get("/turnos/hoy", response_model=list[TurnoOut])
def get_turnos_hoy(
    sede_id: int = Query(..., description="Sede activa en recepción (aislamiento entre sedes)"),
    sala_id: int | None = Query(None),
    estado: str | None = Query(None),
    busqueda: str | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_recepcion),
):
    return [
        _turno_out(t)
        for t in svc.list_turnos_hoy(db, sede_id=sede_id, sala_id=sala_id, estado=estado, busqueda=busqueda)
    ]


# --- Facturación ---


@router.post("/facturacion/desconectar", response_model=MessageOut)
async def post_facturacion_desconectar(
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    """Cierre explícito: fin de sesión operativa + liberar ventanilla (logout / cambio de puesto)."""
    from app.services.digiturno_operador_sesion_service import finalizar_sesion_operativa
    from app.services.digiturno_ventanilla_notify import notify_tras_liberar_usuario

    from app.services.digiturno_ventanilla_retencion import limpiar_retencion_usuario

    fac_conexion_svc.cerrar_pausas_usuario(db, user, user.id)
    finalizar_sesion_operativa(db, user.id, user=user, motivo="desconexion_explicita")
    db.commit()
    limpiar_retencion_usuario(user.id)
    liberadas = svc.liberar_todos_puestos_usuario(db, user.id)
    if liberadas:
        await notify_tras_liberar_usuario(db, liberadas)
    try:
        await notify_monitoreo_actualizado()
    except Exception:
        logger.exception("notify_monitoreo_actualizado falló")
    return MessageOut(message="Ventanilla liberada")


@router.post("/facturacion/reattach", response_model=VentanillaOut)
async def post_facturacion_reattach(
    body: FacturacionReattachBody,
    response: Response,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    from app.services.digiturno_facturacion_presencia_service import (
        ReattachVentanillaError,
        reattach_facturacion_operador,
    )

    _set_no_cache_headers(response)
    try:
        row = await reattach_facturacion_operador(
            db,
            user,
            ventanilla_id=body.ventanilla_id,
            sede_id=body.sede_id,
            sala_id=body.sala_id,
            tab_id=body.tab_id,
        )
    except ReattachVentanillaError as exc:
        if exc.code == "not_found":
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        if exc.code == "ventanilla_ocupada_por_otro":
            raise HTTPException(status_code=409, detail="ventanilla_ocupada_por_otro") from exc
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return VentanillaOut(**svc.serializar_ventanilla_admin(db, row, username_hint=user.username))


@router.post("/facturacion/pagehide", response_model=MessageOut)
async def post_facturacion_pagehide(
    body: FacturacionPagehideBody,
    user: Usuario = Depends(require_facturacion),
):
    from app.websocket.digiturno_ventanilla_presence import digiturno_ventanilla_presence

    digiturno_ventanilla_presence.notify_pagehide(user.id, body.tab_id)
    return MessageOut(message="ok")


@router.get(
    "/facturacion/mi-produccion-autorizaciones",
    response_model=MiProduccionAutorizacionesOut,
)
def get_mi_produccion_autorizaciones(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    mes_analisis: str | None = Query(None, pattern=r"^\d{4}-\d{2}$"),
    periodo: str | None = Query(None, pattern=r"^\d{4}-\d{2}$"),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_autorizaciones),
):
    if fecha_inicio and fecha_fin and fecha_fin < fecha_inicio:
        raise HTTPException(status_code=400, detail="fecha_fin debe ser >= fecha_inicio")
    try:
        data = prod_aut_svc.mi_produccion_autorizaciones_personal(
            db,
            user.id,
            fecha_inicio=fecha_inicio,
            fecha_fin=fecha_fin,
            mes_analisis=mes_analisis,
            periodo=periodo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    data["username"] = user.username
    if not data.get("usuario_nombre"):
        data["usuario_nombre"] = user.username
    data["usuario_id"] = user.id
    return MiProduccionAutorizacionesOut(**data)


@router.get("/facturacion/estado-conexion", response_model=FacturacionEstadoConexionOut)
async def get_facturacion_estado_conexion(
    response: Response,
    ventanilla_id: int = Query(..., ge=1),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    _set_no_cache_headers(response)
    await _ensure_daily_auto_reset_y_notificar(db)
    data = fac_conexion_svc.consultar_estado_conexion(db, user, ventanilla_id)
    return _merge_ventanilla_llamado_automatico(db, ventanilla_id, data)


@router.post("/facturacion/estado-conexion", response_model=FacturacionEstadoConexionOut)
async def post_facturacion_estado_conexion(
    body: FacturacionEstadoConexionBody,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        data = fac_conexion_svc.establecer_estado_conexion(
            db,
            user,
            ventanilla_id=body.ventanilla_id,
            sede_id=body.sede_id,
            sala_id=body.sala_id,
            desconectado=body.desconectado,
            motivo=body.motivo,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    db.commit()
    try:
        await notify_monitoreo_actualizado()
    except Exception:
        logger.exception("notify_monitoreo_actualizado falló")
    return _merge_ventanilla_llamado_automatico(db, body.ventanilla_id, data)


@router.get(
    "/admin/ventanillas/auto-reset-config",
    response_model=VentanillaAutoResetConfigOut,
)
async def get_ventanillas_auto_reset_config(
    response: Response,
    _: Usuario = Depends(require_digiturno_read),
):
    from app.services import digiturno_auto_reset_service as auto_reset_svc

    _set_no_cache_headers(response)
    return VentanillaAutoResetConfigOut(**auto_reset_svc.config_for_api())


@router.put(
    "/admin/ventanillas/auto-reset-config",
    response_model=VentanillaAutoResetConfigOut,
)
async def put_ventanillas_auto_reset_config(
    body: VentanillaAutoResetConfigUpdate,
    response: Response,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_admin),
):
    from app.services import digiturno_auto_reset_service as auto_reset_svc

    _set_no_cache_headers(response)
    data = auto_reset_svc.set_auto_reset_medianoche_activo(db, user, body.activo)
    return VentanillaAutoResetConfigOut(**data)


@router.patch(
    "/admin/ventanillas/{ventanilla_id}/llamado-automatico",
    response_model=VentanillaOut,
)
async def patch_ventanilla_llamado_automatico(
    ventanilla_id: int,
    body: VentanillaLlamadoAutomaticoUpdate,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        row = svc.actualizar_llamado_automatico_ventanilla(
            db,
            ventanilla_id,
            llamado_automatico=body.llamado_automatico,
            tiempo_espera_segundos=body.tiempo_espera_segundos,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_ventanilla_config(db, row)
    return VentanillaOut(**svc.serializar_ventanilla_admin(db, row))


@router.post("/ventanillas/{ventanilla_id}/ocupar", response_model=VentanillaOut)
async def post_ocupar_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    from app.services.digiturno_ventanilla_notify import notify_ventanillas_por_ids

    try:
        row, usuario_saliente_id, prev_ids = svc.ocupar_ventanilla(db, ventanilla_id, user.id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    ids_notify = set(prev_ids) | {row.id}
    await notify_ventanillas_por_ids(db, list(ids_notify))
    if usuario_saliente_id is not None:
        await _notify_ventanilla_relevada(
            db, row, user=user, usuario_saliente_id=usuario_saliente_id
        )
    try:
        from app.models.entities import Sala
        from app.services.digiturno_operador_sesion_service import (
            debe_preservar_inicio_presencia,
            iniciar_sesion_operativa,
        )

        sede_id = db.query(Sala.sede_id).filter(Sala.id == row.sala_id).scalar()
        iniciar_sesion_operativa(
            db,
            user,
            ventanilla_id=row.id,
            sede_id=int(sede_id) if sede_id is not None else None,
            sala_id=row.sala_id,
            nueva_presencia=not debe_preservar_inicio_presencia(user.id),
        )
        db.commit()
        await notify_monitoreo_actualizado()
    except Exception:
        logger.exception("notify_monitoreo_actualizado falló")
    return VentanillaOut(**svc.serializar_ventanilla_admin(db, row, username_hint=user.username))


@router.get("/ventanillas/{ventanilla_id}/turno-activo", response_model=TurnoOut | None)
def get_turno_activo_en_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
):
    turno = svc.get_turno_activo_ventanilla(db, ventanilla_id)
    if not turno:
        return None
    return _turno_out(turno)


@router.post("/ventanillas/{ventanilla_id}/liberar-atrapado", response_model=LiberarAtrapadosOut)
async def post_liberar_atrapado(
    ventanilla_id: int,
    turno_id: int | None = Query(None),
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    turnos = svc.liberar_turnos_atrapados_ventanilla(
        db, ventanilla_id, turno_id=turno_id
    )
    if not turnos:
        raise HTTPException(
            status_code=404,
            detail="No hay turnos atrapados en esta ventanilla",
        )
    fichas = [t.codigo_ficha for t in turnos]
    salas = {t.sala_id for t in turnos}
    for sala_id in salas:
        await _notify_cola(sala_id, db=db, action="liberar_atrapado")
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "LIBERAR_TURNO_ATRAPADO",
        f"Ventanilla {ventanilla_id}: {', '.join(fichas)} → ESPERA_MEDICO",
    )
    db.commit()
    count = len(turnos)
    return LiberarAtrapadosOut(
        liberados=count,
        fichas=fichas,
        mensaje="Turno(s) liberado(s) y enviado(s) a espera de médico.",
    )


@router.post("/ventanillas/{ventanilla_id}/liberar", response_model=VentanillaOut)
async def post_liberar_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    from app.services.digiturno_ventanilla_notify import notify_ventanilla_estado

    try:
        row = svc.liberar_ventanilla(db, ventanilla_id, user.id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    await notify_ventanilla_estado(db, row)
    try:
        await notify_monitoreo_actualizado()
    except Exception:
        logger.exception("notify_monitoreo_actualizado falló")
    return VentanillaOut(**svc.serializar_ventanilla_admin(db, row))


@router.get("/admin/asignacion-ventanillas/resumen", response_model=AsignacionVentanillasResumenOut)
def get_admin_asignacion_ventanillas_resumen(
    sede_id: int | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_catalog_write),
):
    return svc.get_asignacion_ventanillas_resumen(db, sede_id)


@router.get("/admin/asignacion-ventanillas", response_model=AsignacionVentanillasOut)
def get_admin_asignacion_ventanillas(
    sede_id: int = Query(...),
    sala_id: int = Query(...),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_catalog_write),
):
    return svc.get_asignacion_ventanillas(db, sede_id, sala_id)


@router.post("/admin/ventanillas/{ventanilla_id}/letras")
async def post_asignar_letras_ventanilla(
    ventanilla_id: int,
    body: VentanillaLetrasBody,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        vent = svc.asignar_letras_ventanilla(
            db,
            ventanilla_id,
            letra_id=body.letra_id,
            letra_ids=body.letra_ids,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "ASIGNAR_LETRAS_VENTANILLA",
        f"Ventanilla {ventanilla_id}: letras asignadas",
    )
    db.commit()
    await _notify_cola(vent.sala_id, db=db, action="asignacion_ventanilla_letras")
    return {"ok": True, "ventanilla_id": ventanilla_id}


@router.delete("/admin/ventanillas/{ventanilla_id}/letras/{letra_id}")
async def delete_letra_ventanilla(
    ventanilla_id: int,
    letra_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        vent = svc.quitar_letra_ventanilla(db, ventanilla_id, letra_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "QUITAR_LETRA_VENTANILLA",
        f"Ventanilla {ventanilla_id}: letra {letra_id} removida",
    )
    db.commit()
    await _notify_cola(vent.sala_id, db=db, action="asignacion_ventanilla_letras")
    return {"ok": True}


@router.delete("/admin/ventanillas/{ventanilla_id}/letras")
async def delete_todas_letras_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        vent = svc.limpiar_letras_ventanilla(db, ventanilla_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "LIMPIAR_LETRAS_VENTANILLA",
        f"Ventanilla {ventanilla_id}: asignaciones limpiadas",
    )
    db.commit()
    await _notify_cola(vent.sala_id, db=db, action="asignacion_ventanilla_letras")
    return {"ok": True}


@router.get("/admin/recepciones", response_model=list[RecepcionPuestoOut])
def get_admin_recepciones(
    sala_id: int | None = Query(None),
    sede_id: int | None = Query(None),
    solo_activas: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_catalog_write),
):
    rows = recep_svc.list_recepciones(
        db, sala_id, sede_id, solo_activas, include_letras=True
    )
    return [RecepcionPuestoOut(**r) for r in rows]


@router.post("/admin/recepciones", response_model=RecepcionPuestoOut, status_code=status.HTTP_201_CREATED)
async def post_admin_recepcion(
    body: RecepcionPuestoBase,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        row = recep_svc.create_recepcion(db, body.sala_id, body.nombre, bool(body.activo))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    nombre = display_puesto_nombre(row.numero)
    await registrar_auditoria(
        db, user, "DIGITURNO", "CREAR_RECEPCION", f"Puesto {nombre} sala {row.sala_id}"
    )
    db.commit()
    return RecepcionPuestoOut(
        id=row.id,
        sala_id=row.sala_id,
        nombre=nombre,
        activo=bool(row.activo),
        descripcion=row.descripcion,
        fecha_creacion=row.fecha_creacion,
        letras_asignadas=[],
    )


@router.put("/admin/recepciones/{recepcion_id}", response_model=RecepcionPuestoOut)
async def put_admin_recepcion(
    recepcion_id: int,
    body: RecepcionPuestoUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        row = recep_svc.update_recepcion(
            db,
            recepcion_id,
            sala_id=body.sala_id,
            nombre=body.nombre,
            activo=bool(body.activo) if body.activo is not None else None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not row:
        raise HTTPException(status_code=404, detail="Puesto de recepción no encontrado")
    await registrar_auditoria(
        db, user, "DIGITURNO", "EDITAR_RECEPCION", f"Puesto id {recepcion_id}"
    )
    db.commit()
    return RecepcionPuestoOut(
        id=row.id,
        sala_id=row.sala_id,
        nombre=display_puesto_nombre(row.numero),
        activo=bool(row.activo),
        descripcion=row.descripcion,
        fecha_creacion=row.fecha_creacion,
        letras_asignadas=svc.letras_asignadas_ventanilla(db, row.id),
    )


@router.delete("/admin/recepciones/{recepcion_id}", response_model=MessageOut)
async def delete_admin_recepcion(
    recepcion_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        if not recep_svc.delete_recepcion(db, recepcion_id):
            raise HTTPException(status_code=404, detail="Puesto de recepción no encontrado")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db, user, "DIGITURNO", "ELIMINAR_RECEPCION", f"Puesto id {recepcion_id}"
    )
    db.commit()
    return MessageOut(message="Puesto de recepción eliminado")


@router.get("/admin/asignacion-recepciones", response_model=AsignacionRecepcionesOut)
def get_admin_asignacion_recepciones(
    sede_id: int = Query(...),
    sala_id: int = Query(...),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_catalog_write),
):
    return recep_svc.get_asignacion_recepciones(db, sede_id, sala_id)


@router.post("/admin/salas/{sala_id}/letras")
async def post_asignar_letra_sala_destino(
    sala_id: int,
    body: VentanillaLetrasBody,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    from app.models.entities import Sala

    try:
        if body.letra_ids:
            recep_svc.sync_letras_sala_destino(db, sala_id, body.letra_ids)
        elif body.letra_id is not None:
            recep_svc.asignar_letra_sala_destino(db, sala_id, body.letra_id)
        else:
            raise HTTPException(status_code=400, detail="Indique letra_id o letra_ids")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    sala = db.query(Sala).filter(Sala.id == sala_id).first()
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "ASIGNAR_LETRA_SALA_RECEPCION",
        f"Sala {sala_id}: letra {body.letra_id} asignada para fichas",
    )
    if sala:
        await _notify_cola(sala_id, db=db, action="asignacion_recepcion_letras")
    return {"ok": True, "sala_id": sala_id}


@router.delete("/admin/salas/{sala_id}/letras/{letra_id}")
async def delete_letra_sala_destino(
    sala_id: int,
    letra_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        recep_svc.quitar_letra_sala_destino(db, sala_id, letra_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "QUITAR_LETRA_SALA_RECEPCION",
        f"Sala {sala_id}: letra {letra_id} removida",
    )
    await _notify_cola(sala_id, db=db, action="asignacion_recepcion_letras")
    return {"ok": True, "sala_id": sala_id}


@router.delete("/admin/salas/{sala_id}/letras")
async def delete_todas_letras_sala_destino(
    sala_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    recep_svc.limpiar_letras_sala_destino(db, sala_id)
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "LIMPIAR_LETRAS_SALA_RECEPCION",
        f"Sala {sala_id}: asignaciones de letras limpiadas",
    )
    await _notify_cola(sala_id, db=db, action="asignacion_recepcion_letras")
    return {"ok": True, "sala_id": sala_id}


@router.post("/admin/recepciones/{recepcion_id}/letras")
async def post_asignar_letras_recepcion(
    recepcion_id: int,
    body: VentanillaLetrasBody,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        recep_svc.asignar_letras_recepcion(
            db,
            recepcion_id,
            letra_id=body.letra_id,
            letra_ids=body.letra_ids,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "ASIGNAR_LETRAS_RECEPCION",
        f"Puesto recepción {recepcion_id}: letras asignadas",
    )
    db.commit()
    return {"ok": True, "recepcion_id": recepcion_id}


@router.delete("/admin/recepciones/{recepcion_id}/letras/{letra_id}")
async def delete_letra_recepcion(
    recepcion_id: int,
    letra_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        recep_svc.quitar_letra_recepcion(db, recepcion_id, letra_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "QUITAR_LETRA_RECEPCION",
        f"Puesto {recepcion_id}: letra {letra_id} removida",
    )
    db.commit()
    return {"ok": True}


@router.delete("/admin/recepciones/{recepcion_id}/letras")
async def delete_todas_letras_recepcion(
    recepcion_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_digiturno_catalog_write),
):
    try:
        recep_svc.limpiar_letras_recepcion(db, recepcion_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "LIMPIAR_LETRAS_RECEPCION",
        f"Puesto {recepcion_id}: asignaciones limpiadas",
    )
    db.commit()
    return {"ok": True}


@router.get("/recepcion/mi-config", response_model=RecepcionMiConfigOut)
def get_recepcion_mi_config(
    response: Response,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    response.headers["Cache-Control"] = "no-store"
    return RecepcionMiConfigOut(**ruc_svc.mi_config(db, user))


@router.post("/recepcion/desconectar", response_model=MessageOut)
def post_recepcion_desconectar(
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    """Libera puestos de recepción del usuario (cierre de sesión o pestaña)."""
    svc.liberar_todos_puestos_usuario(db, user.id)
    return MessageOut(message="Puesto de recepción liberado")


@router.get("/recepcion/letras-disponibles", response_model=RecepcionLetrasDisponiblesOut)
def get_recepcion_letras_disponibles(
    sede_id: int = Query(...),
    sala_id: int = Query(...),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_recepcion),
):
    try:
        return recep_svc.letras_disponibles_recepcion_sala(db, sede_id, sala_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/recepcion/puestos", response_model=RecepcionOperativaOut)
def get_recepcion_puestos_operativos(
    sede_id: int = Query(...),
    sala_id: int = Query(...),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_recepcion),
):
    data = recep_svc.get_recepcion_operativa(db, sede_id, sala_id)
    return RecepcionOperativaOut(
        sede_id=data["sede_id"],
        sala_id=data["sala_id"],
        puestos=[RecepcionPuestoOut(**p) for p in data["puestos"]],
    )


@router.post("/recepcion/puestos/{recepcion_id}/ocupar", response_model=RecepcionPuestoOut)
def post_ocupar_recepcion_puesto(
    recepcion_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    try:
        row = recep_svc.ocupar_recepcion_puesto(db, recepcion_id, user.id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return RecepcionPuestoOut(
        id=row.id,
        sala_id=row.sala_id,
        nombre=display_puesto_nombre(row.numero),
        activo=bool(row.activo),
        descripcion=row.descripcion,
        fecha_creacion=row.fecha_creacion,
        usuario_actual_username=user.username,
        ocupada=True,
    )


@router.post("/recepcion/puestos/{recepcion_id}/liberar", response_model=RecepcionPuestoOut)
def post_liberar_recepcion_puesto(
    recepcion_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    try:
        row = recep_svc.liberar_recepcion_puesto(db, recepcion_id, user.id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return RecepcionPuestoOut(
        id=row.id,
        sala_id=row.sala_id,
        nombre=display_puesto_nombre(row.numero),
        activo=bool(row.activo),
        descripcion=row.descripcion,
        fecha_creacion=row.fecha_creacion,
        usuario_actual_username=None,
        ocupada=False,
    )


@router.get("/cola/{sala_id}", response_model=ColaFacturacionOut)
def get_cola(
    sala_id: int,
    sede_id: int = Query(..., description="Sede de la ventanilla conectada"),
    ventanilla_id: int | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
):
    try:
        data = svc.cola_facturacion(db, sede_id, sala_id, ventanilla_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return ColaFacturacionOut(
        turnos=[_turno_out(t) for t in data["turnos"]],
        letras_asignadas=data.get("letras_asignadas") or [],
        sin_letras_asignadas=bool(data.get("sin_letras_asignadas")),
    )


@router.get("/sedes/{sede_id}/destinos-reasignacion", response_model=DestinosReasignacionOut)
def get_destinos_reasignacion(
    sede_id: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion_or_recepcion),
):
    try:
        return svc.list_destinos_reasignacion(db, sede_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/ventanillas/{ventanilla_id}/llamar-siguiente", response_model=TurnoOut)
async def post_llamar_siguiente(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.llamar_siguiente(db, ventanilla_id, user.id)
    except TurnoActivoEnVentanillaError as exc:
        raise _http_409_turno_activo(exc) from exc
    except TurnoReservadoOtraVentanillaError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except LookupError:
        raise HTTPException(
            status_code=404, detail="No hay fichas en espera en esta sala"
        ) from None
    except ValueError as exc:
        msg = str(exc)
        if "modo desconectado" in msg.lower():
            raise HTTPException(status_code=409, detail=msg) from exc
        raise HTTPException(status_code=400, detail=msg) from exc
    await _notify_llamado(turno, db)
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/llamar", response_model=TurnoOut)
async def post_llamar_turno(
    turno_id: int,
    body: TurnoLlamarBody,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.llamar_turno(db, turno_id, body.ventanilla_id, user.id)
    except TurnoActivoEnVentanillaError as exc:
        raise _http_409_turno_activo(exc) from exc
    except TurnoReservadoOtraVentanillaError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        msg = str(exc)
        if "modo desconectado" in msg.lower():
            raise HTTPException(status_code=409, detail=msg) from exc
        raise HTTPException(status_code=400, detail=msg) from exc
    await _notify_llamado(turno, db)
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/rellamar-tv", response_model=TurnoOut)
async def post_rellamar_tv(
    turno_id: int,
    body: TurnoLlamarBody,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.rellamar_turno_en_tv(db, turno_id, body.ventanilla_id, user.id)
    except TurnoActivoEnVentanillaError as exc:
        raise _http_409_turno_activo(exc) from exc
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_llamado(turno, db)
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/iniciar-atencion", response_model=TurnoOut)
async def post_iniciar_atencion(
    turno_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.iniciar_atencion(db, turno_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _auditar_digiturno_operacion(
        db,
        user,
        aud_det.ACCION_INICIAR_ATENCION,
        aud_det.detalle_iniciar_atencion(db, turno),
    )
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/finalizar-facturacion", response_model=TurnoOut)
async def post_finalizar_facturacion(
    turno_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.finalizar_facturacion(db, turno_id, operador_rol=user.rol)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _auditar_digiturno_operacion(
        db,
        user,
        aud_det.accion_finalizar_atencion(user.rol),
        aud_det.detalle_finalizar_atencion(db, turno),
    )
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/no-presentado", response_model=TurnoOut)
async def post_no_presentado(
    turno_id: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.marcar_no_presentado(db, turno_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/anular", response_model=TurnoOut)
async def post_anular_turno(
    turno_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.anular_turno(db, turno_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await registrar_auditoria(
        db, user, "DIGITURNO", "ANULAR_TURNO", f"Ficha {turno.codigo_ficha} anulada"
    )
    db.commit()
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/reasignar", response_model=TurnoOut)
async def post_reasignar_turno(
    turno_id: int,
    body: TurnoReasignarDestino,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion_or_recepcion),
):
    turno_previo = svc.get_turno_breve(db, turno_id)
    if not turno_previo:
        raise HTTPException(status_code=404, detail="Turno no encontrado")
    origen = _resolve_origen_reasign_destino(user, turno_previo["estado"])
    try:
        turno, sala_origen = svc.reasignar_turno_a_destino(
            db,
            turno_id,
            sala_destino_id=body.sala_destino_id,
            ventanilla_destino_id=body.ventanilla_destino_id,
            origen=origen,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    detalle = f"Ficha {turno.codigo_ficha} reasignada a sala {body.sala_destino_id}"
    if body.ventanilla_destino_id:
        detalle += f", ventanilla {body.ventanilla_destino_id}"
    else:
        detalle += ", cola general del piso"
    if body.motivo:
        detalle += f" — {body.motivo}"
    await registrar_auditoria(db, user, "DIGITURNO", "REASIGNAR_TURNO", detalle)
    db.commit()
    await _notify_cola(
        sala_origen,
        sede_id=turno.sede_id,
        action="reasignar",
        codigo_ficha=turno.codigo_ficha,
    )
    if body.sala_destino_id != sala_origen:
        await _notify_cola(
            body.sala_destino_id,
            db=db,
            action="reasignar",
            codigo_ficha=turno.codigo_ficha,
        )
    return _turno_out(turno)


@router.patch("/turnos/{turno_id}/reasignar-ventanilla", response_model=TurnoOut)
async def patch_reasignar_ventanilla(
    turno_id: int,
    body: TurnoReasignarVentanilla,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.reasignar_ventanilla_turno(
            db, turno_id, body.nueva_ventanilla_id, user.id
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    detalle = f"Ficha {turno.codigo_ficha} reasignada a ventanilla {turno.ventanilla_id}"
    if body.motivo:
        detalle += f" — {body.motivo}"
    await registrar_auditoria(db, user, "DIGITURNO", "REASIGNAR_VENTANILLA", detalle)
    db.commit()
    await _notify_llamado(turno, db)
    await _notify_cola(turno.sala_id, sede_id=turno.sede_id)
    return _turno_out(turno)


# --- Pantalla / estadísticas ---


@router.get("/pantallas/{identificador}/estado", response_model=PantallaDigiturnoEstadoOut)
def get_pantalla_estado(
    identificador: str,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_pantalla_panel),
):
    data = svc.pantalla_estado_digiturno(db, identificador)
    return PantallaDigiturnoEstadoOut(**data)


@router.patch("/pantallas/{identificador}/modo", response_model=PantallaOut)
async def patch_pantalla_modo_digiturno(
    identificador: str,
    body: PantallaModoUpdate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_pantalla_panel),
):
    try:
        modo = body.resolved_modo()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    try:
        pantalla = await pant_svc.apply_modo_visualizacion(db, identificador, modo, user)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return pantalla


@router.get("/estadisticas", response_model=EstadisticasDigiturnoOut)
def get_estadisticas(
    fecha_inicio: date = Query(...),
    fecha_fin: date = Query(...),
    sede_id: int | None = Query(None),
    sala_id: int | None = Query(None),
    letra_id: int | None = Query(None),
    area: str = Query("todos", description="todos | facturacion | autorizaciones"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin_panel),
):
    if fecha_fin < fecha_inicio:
        raise HTTPException(status_code=400, detail="fecha_fin debe ser >= fecha_inicio")
    a = area.strip().lower()
    if a not in ("todos", "facturacion", "autorizaciones"):
        raise HTTPException(status_code=400, detail="area inválida")
    data = svc.estadisticas_digiturno(
        db, fecha_inicio, fecha_fin, sede_id, sala_id, letra_id, area=a
    )
    return EstadisticasDigiturnoOut(**data)


@router.get("/analitica/produccion-facturacion", response_model=ProduccionFacturacionOut)
def get_produccion_facturacion(
    fecha_inicio: date | None = Query(None),
    fecha_fin: date | None = Query(None),
    sede_id: int | None = Query(None, ge=1),
    sala_id: int | None = Query(None, ge=1),
    facturador_id: int | None = Query(None, ge=1),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin_panel),
):
    today = today_bogota()
    ini = fecha_inicio or today
    fin = fecha_fin or today
    if fin < ini:
        raise HTTPException(status_code=400, detail="fecha_fin debe ser >= fecha_inicio")
    return produccion_facturacion(db, ini, fin, sede_id, sala_id, facturador_id)


def _monitoreo_no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"


@router.get("/analitica/monitoreo/dia", response_model=MonitoreoDiaOut)
def get_monitoreo_dia(
    response: Response,
    fecha: date | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin),
):
    _monitoreo_no_store(response)
    today = today_bogota()
    return monitoreo_svc.monitoreo_dia(db, today)


@router.get(
    "/analitica/monitoreo/usuario/{usuario_id}",
    response_model=MonitoreoUsuarioDetalleOut,
)
def get_monitoreo_usuario(
    usuario_id: int,
    response: Response,
    fecha: date | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin),
):
    _monitoreo_no_store(response)
    today = today_bogota()
    det = monitoreo_svc.monitoreo_usuario_detalle(db, usuario_id, today)
    if not det:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")
    return det