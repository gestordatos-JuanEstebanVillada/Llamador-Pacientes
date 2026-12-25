from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.auth.security import create_access_token, verify_password
from app.database import get_db
from app.models.entities import Usuario
from app.schemas.common import LoginRequest, MessageOut, TokenResponse, UsuarioOut
from app.services.audit_service import registrar_auditoria
from app.services import digiturno_facturacion_conexion_service as fac_conexion_svc
from app.services.digiturno_service import liberar_todos_puestos_usuario
from app.services.usuario_admin_service import (
    build_usuario_out,
    find_usuario_by_username,
    normalize_username,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


async def _read_login_credentials(request: Request) -> tuple[str, str]:
    content_type = request.headers.get("content-type", "")

    if "application/json" in content_type:
        data = await request.json()
        username = data.get("username")
        password = data.get("password")
    elif (
        "application/x-www-form-urlencoded" in content_type
        or "multipart/form-data" in content_type
    ):
        form = await request.form()
        username = form.get("username")
        password = form.get("password")
    else:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Use application/json o application/x-www-form-urlencoded",
        )

    if not username or not password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="username y password son obligatorios",
        )
    return str(username).strip(), str(password)


def _authenticate_user(db: Session, username: str, password: str) -> Usuario:
    username_stripped = username.strip()
    if not username_stripped:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales inválidas",
        )
    user = find_usuario_by_username(db, normalize_username(username_stripped))
    if not user or user.activo != 1 or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Credenciales inválidas")
    return user


def _build_token_response(db: Session, user: Usuario) -> TokenResponse:
    profile = build_usuario_out(db, user)
    token = create_access_token(user.username, {"rol": user.rol, "medico_id": user.medico_id})
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        rol=user.rol,
        username=user.username,
        medico_id=user.medico_id,
        medico_nombre=profile.medico_nombre,
        modulos_permitidos=profile.modulos_permitidos,
    )


@router.post("/login", response_model=TokenResponse)
async def login(request: Request, db: Session = Depends(get_db)):
    from app.services.digiturno_operador_sesion_service import finalizar_sesion_operativa

    username, password = await _read_login_credentials(request)
    user = _authenticate_user(db, username, password)
    finalizar_sesion_operativa(db, user.id, user=user, motivo="login")
    liberadas = liberar_todos_puestos_usuario(db, user.id)
    await registrar_auditoria(
        db, user, "AUTH", "LOGIN", f"Inicio de sesión exitoso (usuario {user.username})"
    )
    db.commit()
    if liberadas:
        from app.services.digiturno_ventanilla_notify import notify_tras_liberar_usuario

        await notify_tras_liberar_usuario(db, liberadas)
    try:
        from app.websocket.monitoreo_hub import notify_monitoreo_actualizado

        await notify_monitoreo_actualizado()
    except Exception:
        pass
    return _build_token_response(db, user)


@router.post("/login/json", response_model=TokenResponse, include_in_schema=False)
async def login_json(body: LoginRequest, db: Session = Depends(get_db)):
    from app.services.digiturno_operador_sesion_service import finalizar_sesion_operativa

    user = _authenticate_user(db, body.username, body.password)
    finalizar_sesion_operativa(db, user.id, user=user, motivo="login")
    liberadas = liberar_todos_puestos_usuario(db, user.id)
    await registrar_auditoria(
        db, user, "AUTH", "LOGIN", f"Inicio de sesión exitoso (usuario {user.username})"
    )
    db.commit()
    if liberadas:
        from app.services.digiturno_ventanilla_notify import notify_tras_liberar_usuario

        await notify_tras_liberar_usuario(db, liberadas)
    try:
        from app.websocket.monitoreo_hub import notify_monitoreo_actualizado

        await notify_monitoreo_actualizado()
    except Exception:
        pass
    return _build_token_response(db, user)


@router.post("/logout", response_model=MessageOut)
async def logout(user: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    from app.services.digiturno_operador_sesion_service import finalizar_sesion_operativa
    from app.websocket.monitoreo_hub import notify_monitoreo_actualizado

    from app.services.digiturno_ventanilla_retencion import limpiar_retencion_usuario

    fac_conexion_svc.cerrar_pausas_usuario(db, user, user.id)
    finalizar_sesion_operativa(db, user.id, user=user, motivo="logout")
    limpiar_retencion_usuario(user.id)
    liberadas = liberar_todos_puestos_usuario(db, user.id)
    await registrar_auditoria(
        db, user, "AUTH", "LOGOUT", f"Cierre de sesión (usuario {user.username})"
    )
    db.commit()
    if liberadas:
        from app.services.digiturno_ventanilla_notify import notify_tras_liberar_usuario

        await notify_tras_liberar_usuario(db, liberadas)
    try:
        await notify_monitoreo_actualizado()
    except Exception:
        pass
    return MessageOut(message="Sesión cerrada")


@router.get("/me", response_model=UsuarioOut)
def me(user: Usuario = Depends(get_current_user), db: Session = Depends(get_db)):
    return build_usuario_out(db, user)
