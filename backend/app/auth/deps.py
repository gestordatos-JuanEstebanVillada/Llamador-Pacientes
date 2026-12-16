from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.auth.admin_modules import assert_gestor_api_access

from app.auth.roles import (
    FACTURACION_PANEL_ROLES,
    FACTURACION_STAFF_ROLES,
    es_rol_autorizaciones,
)
from app.auth.security import decode_access_token
from app.database import get_db
from app.models.entities import Usuario

security_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security_scheme),
    db: Session = Depends(get_db),
) -> Usuario:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="No autenticado")
    payload = decode_access_token(credentials.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token inválido")
    username = payload["sub"]
    user = db.query(Usuario).filter(Usuario.username == username, Usuario.activo == 1).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuario no encontrado")
    return user


def require_admin(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol != "ADMIN":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Se requiere rol ADMIN")
    return user


def require_admin_panel(
    request: Request,
    user: Usuario = Depends(get_current_user),
) -> Usuario:
    if user.rol not in ("ADMIN", "GESTOR"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol ADMIN o GESTOR",
        )
    assert_gestor_api_access(user, request.url.path)
    return user


def require_medico(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in ("MEDICO", "ADMIN"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Se requiere rol MEDICO")
    return user


def require_medico_only(user: Usuario = Depends(get_current_user)) -> Usuario:
    """Solo cuentas con rol MEDICO (sin ADMIN ni otros)."""
    if user.rol != "MEDICO":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Se requiere rol MEDICO")
    return user


def require_pantalla(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in ("PANTALLA", "ADMIN"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Se requiere rol PANTALLA")
    return user


def require_pantalla_panel(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in ("PANTALLA", "ADMIN", "GESTOR"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acceso denegado")
    return user


def require_location_reader(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in (
        "ADMIN",
        "GESTOR",
        "MEDICO",
        "PANTALLA",
        "RECEPCION",
        "FACTURACION",
        "AUTORIZACIONES",
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acceso denegado")
    return user


def require_recepcion(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in ("RECEPCION", "ADMIN"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Se requiere rol RECEPCION")
    return user


def require_facturacion(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in FACTURACION_PANEL_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol de panel de facturación",
        )
    return user


def require_autorizaciones(user: Usuario = Depends(get_current_user)) -> Usuario:
    if not es_rol_autorizaciones(user.rol):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol AUTORIZACIONES",
        )
    return user


def require_facturacion_or_recepcion(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in (*FACTURACION_STAFF_ROLES, "RECEPCION", "ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol FACTURACION, AUTORIZACIONES o RECEPCION",
        )
    return user


def require_digiturno_catalog_write(
    request: Request,
    user: Usuario = Depends(get_current_user),
) -> Usuario:
    if user.rol not in ("ADMIN", "GESTOR"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Se requiere rol ADMIN o GESTOR")
    assert_gestor_api_access(user, request.url.path)
    return user


def require_digiturno_read(user: Usuario = Depends(get_current_user)) -> Usuario:
    if user.rol not in (
        "ADMIN",
        "GESTOR",
        "RECEPCION",
        "FACTURACION",
        "AUTORIZACIONES",
        "PANTALLA",
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acceso denegado")
    return user
