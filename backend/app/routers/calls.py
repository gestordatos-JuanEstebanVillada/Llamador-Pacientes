from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.auth.deps import require_medico
from app.config import get_settings
from app.database import get_db
from app.models.entities import Consultorio, Llamada, Sala, Usuario
from app.schemas.common import CallCreate, CurrentCallOut
from app.services.call_idempotency import get_recent_duplicate, remember_recent_call
from app.services.call_post_tasks import (
    run_auditoria_llamar_background,
    run_link_medico_call_background,
)
from app.services.call_service import (
    call_to_ws_payload,
    create_patient_call,
    obtener_ultimos_llamados_medicos_sala_ws,
)
from app.services.presence_service import touch_presence_from_call
from app.websocket.admin_presence_manager import notify_consultorios_presencia_actualizada
from app.websocket.manager import sala_manager

router = APIRouter(prefix="/api/calls", tags=["calls"])

_NO_INTERNET_MSG = (
    "No se puede llamar al paciente porque no hay conexión a internet. "
    "Verifique su red y que la pantalla de la sala esté conectada."
)


@router.post("", response_model=CurrentCallOut)
async def create_call(
    body: CallCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: Usuario = Depends(require_medico),
):
    consultorio = (
        db.query(Consultorio)
        .filter(Consultorio.id == body.consultorio_id, Consultorio.activo == 1)
        .first()
    )
    if not consultorio:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consultorio no encontrado")

    if not await sala_manager.has_active_screens(consultorio.sala_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=_NO_INTERNET_MSG,
        )

    duplicate = get_recent_duplicate(
        consultorio.sala_id,
        consultorio.numero,
        body.paciente_nombre,
    )
    if duplicate:
        return duplicate

    medico_id = user.medico_id
    try:
        llamada = create_patient_call(db, body.consultorio_id, body.paciente_nombre, medico_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    llamada = (
        db.query(Llamada)
        .options(joinedload(Llamada.consultorio).joinedload(Consultorio.sala).joinedload(Sala.sede))
        .filter(Llamada.id == llamada.id)
        .first()
    )

    sala = llamada.consultorio.sala
    ws_payload = call_to_ws_payload(llamada)
    ws_payload["llamados_medicos"] = obtener_ultimos_llamados_medicos_sala_ws(db, sala.id, limit=30)

    touch_presence_from_call(db, user, consultorio)
    await notify_consultorios_presencia_actualizada()

    sede = sala.sede
    ttl = get_settings().call_ttl_seconds
    response = CurrentCallOut(
        call_id=llamada.id,
        paciente_nombre=llamada.paciente_nombre,
        consultorio_numero=llamada.consultorio.numero,
        sala_nombre=sala.nombre,
        sede_nombre=sede.nombre if sede else "",
        fecha_llamada=llamada.fecha_llamada,
        fecha_expiracion=llamada.fecha_expiracion,
        ttl_seconds=ttl,
    )
    remember_recent_call(
        consultorio.sala_id,
        consultorio.numero,
        body.paciente_nombre,
        response,
    )

    await sala_manager.send_to_sala(sala.id, ws_payload)
    background_tasks.add_task(
        run_link_medico_call_background,
        llamada.id,
        medico_id,
        llamada.paciente_nombre,
    )
    background_tasks.add_task(
        run_auditoria_llamar_background,
        user.id,
        llamada.paciente_nombre,
        llamada.consultorio.numero,
    )
    return response
