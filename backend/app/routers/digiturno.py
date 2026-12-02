from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.auth.deps import (
    get_current_user,
    require_admin_panel,
    require_digiturno_catalog_write,
    require_digiturno_read,
    require_facturacion,
    require_pantalla_panel,
    require_recepcion,
)
from app.services import pantalla_service as pant_svc
from app.schemas.common import PantallaModoUpdate, PantallaOut
from app.database import get_db
from app.models.entities import Usuario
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
)
from app.services.digiturno_service import TurnoActivoEnVentanillaError
from app.services.audit_service import registrar_auditoria
from app.services.digiturno_paciente_service import consultar_paciente_por_cedula
from app.services import digiturno_service as svc
from app.websocket.manager import sala_manager

router = APIRouter(prefix="/api/digiturno", tags=["digiturno"])


def _turno_out(turno) -> TurnoOut:
    if isinstance(turno, dict):
        return TurnoOut(**turno)
    return TurnoOut(**svc.turno_to_dict(turno))


async def _notify_cola(
    sala_id: int,
    *,
    action: str | None = None,
    codigo_ficha: str | None = None,
) -> None:
    payload = svc.cola_actualizada_payload(sala_id, action=action, codigo_ficha=codigo_ficha)
    await sala_manager.send_digiturno_sala(sala_id, payload)


async def _notify_llamado(turno) -> None:
    payload = svc.build_llamado_ws_payload(turno)
    sala_id = payload.pop("sala_id")
    await sala_manager.send_to_screens(sala_id, payload)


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


@router.get("/ventanillas", response_model=list[VentanillaOut])
def get_ventanillas(
    sala_id: int | None = Query(None),
    sede_id: int | None = Query(None),
    solo_activas: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_digiturno_read),
):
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
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_recepcion),
):
    data = consultar_paciente_por_cedula(db, cedula)
    return PacienteConsultaOut(**data)


@router.post("/turnos", response_model=TurnoOut, status_code=status.HTTP_201_CREATED)
async def post_turno(
    body: TurnoCreate,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_recepcion),
):
    try:
        turno = svc.emitir_turno(
            db,
            sede_id=body.sede_id,
            sala_id=body.sala_id,
            letra_id=body.letra_id,
            prioridad_id=body.prioridad_id,
            paciente_cedula=body.paciente_cedula,
            paciente_nombre=body.paciente_nombre,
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
        f"Ficha {turno.codigo_ficha} cédula {turno.paciente_cedula}",
    )
    db.commit()
    await _notify_cola(body.sala_id, action="nueva_ficha", codigo_ficha=turno.codigo_ficha)
    return _turno_out(turno)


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
    await _notify_cola(turno.sala_id)
    return _turno_out(turno)


@router.get("/turnos/hoy", response_model=list[TurnoOut])
def get_turnos_hoy(
    sede_id: int | None = Query(None),
    sala_id: int | None = Query(None),
    estado: str | None = Query(None),
    busqueda: str | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_recepcion),
):
    return [_turno_out(t) for t in svc.list_turnos_hoy(db, sede_id=sede_id, sala_id=sala_id, estado=estado, busqueda=busqueda)]


# --- Facturación ---


@router.post("/ventanillas/{ventanilla_id}/ocupar", response_model=VentanillaOut)
def post_ocupar_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        row = svc.ocupar_ventanilla(db, ventanilla_id, user.id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return VentanillaOut(
        id=row.id,
        sala_id=row.sala_id,
        numero=row.numero,
        descripcion=row.descripcion,
        activo=bool(row.activo),
        fecha_creacion=row.fecha_creacion,
        usuario_actual_username=user.username,
    )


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
        await _notify_cola(sala_id, action="liberar_atrapado")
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
def post_liberar_ventanilla(
    ventanilla_id: int,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        row = svc.liberar_ventanilla(db, ventanilla_id, user.id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    return VentanillaOut(
        id=row.id,
        sala_id=row.sala_id,
        numero=row.numero,
        descripcion=row.descripcion,
        activo=bool(row.activo),
        fecha_creacion=row.fecha_creacion,
    )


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
    await _notify_cola(vent.sala_id, action="asignacion_ventanilla_letras")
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
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "QUITAR_LETRA_VENTANILLA",
        f"Ventanilla {ventanilla_id}: letra {letra_id} removida",
    )
    db.commit()
    await _notify_cola(vent.sala_id, action="asignacion_ventanilla_letras")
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
    await registrar_auditoria(
        db,
        user,
        "DIGITURNO",
        "LIMPIAR_LETRAS_VENTANILLA",
        f"Ventanilla {ventanilla_id}: asignaciones limpiadas",
    )
    db.commit()
    await _notify_cola(vent.sala_id, action="asignacion_ventanilla_letras")
    return {"ok": True}


@router.get("/cola/{sala_id}", response_model=ColaFacturacionOut)
def get_cola(
    sala_id: int,
    ventanilla_id: int | None = Query(None),
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
):
    data = svc.cola_facturacion(db, sala_id, ventanilla_id)
    return ColaFacturacionOut(
        turnos=[_turno_out(t) for t in data["turnos"]],
        letras_asignadas=data.get("letras_asignadas") or [],
        sin_letras_asignadas=bool(data.get("sin_letras_asignadas")),
    )


@router.get("/sedes/{sede_id}/destinos-reasignacion", response_model=DestinosReasignacionOut)
def get_destinos_reasignacion(
    sede_id: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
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
    except LookupError:
        raise HTTPException(
            status_code=404, detail="No hay fichas en espera en esta sala"
        ) from None
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_llamado(turno)
    await _notify_cola(turno.sala_id)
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
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_llamado(turno)
    await _notify_cola(turno.sala_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/iniciar-atencion", response_model=TurnoOut)
async def post_iniciar_atencion(
    turno_id: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.iniciar_atencion(db, turno_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_cola(turno.sala_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/finalizar-facturacion", response_model=TurnoOut)
async def post_finalizar_facturacion(
    turno_id: int,
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_facturacion),
):
    try:
        turno = svc.finalizar_facturacion(db, turno_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await _notify_cola(turno.sala_id)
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
    await _notify_cola(turno.sala_id)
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
    await _notify_cola(turno.sala_id)
    return _turno_out(turno)


@router.post("/turnos/{turno_id}/reasignar", response_model=TurnoOut)
async def post_reasignar_turno(
    turno_id: int,
    body: TurnoReasignarDestino,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_facturacion),
):
    try:
        turno, sala_origen = svc.reasignar_turno_a_destino(
            db,
            turno_id,
            sala_destino_id=body.sala_destino_id,
            ventanilla_destino_id=body.ventanilla_destino_id,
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
    await _notify_cola(sala_origen, action="reasignar", codigo_ficha=turno.codigo_ficha)
    if body.sala_destino_id != sala_origen:
        await _notify_cola(
            body.sala_destino_id, action="reasignar", codigo_ficha=turno.codigo_ficha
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
    await _notify_llamado(turno)
    await _notify_cola(turno.sala_id)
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
    db: Session = Depends(get_db),
    _: Usuario = Depends(require_admin_panel),
):
    if fecha_fin < fecha_inicio:
        raise HTTPException(status_code=400, detail="fecha_fin debe ser >= fecha_inicio")
    data = svc.estadisticas_digiturno(db, fecha_inicio, fecha_fin, sede_id, sala_id, letra_id)
    return EstadisticasDigiturnoOut(**data)