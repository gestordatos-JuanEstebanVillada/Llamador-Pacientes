from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth.admin_modules import effective_modulos_permitidos, serialize_modulos_permitidos
from app.models.entities import Medico, Usuario
from app.schemas.common import UsuarioOut
from app.services.siide_service import fetch_idemed_by_usernames


def normalize_username(username: str) -> str:
    return username.strip().upper()


def find_usuario_by_username(db: Session, username_clean: str) -> Usuario | None:
    if not username_clean:
        return None
    return (
        db.query(Usuario)
        .filter(func.upper(func.trim(Usuario.username)) == username_clean)
        .first()
    )


def assert_username_available(db: Session, username_clean: str, exclude_id: int | None = None) -> None:
    if not username_clean:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="El nombre de usuario no puede estar vacío.")
    q = db.query(Usuario.id).filter(
        func.upper(func.trim(Usuario.username)) == username_clean,
        Usuario.activo == 1,
    )
    if exclude_id is not None:
        q = q.filter(Usuario.id != exclude_id)
    if q.first():
        if exclude_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"El nombre de usuario '{username_clean}' ya está registrado. No se permiten usuarios duplicados.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Ya existe otro usuario con el nombre '{username_clean}'.",
        )


def resolve_or_create_medico(db: Session, nombre_clean: str) -> int:
    if not nombre_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Debes ingresar el nombre del médico para usuarios con rol MEDICO.",
        )
    existing = (
        db.query(Medico)
        .filter(func.upper(func.trim(Medico.nombre)) == nombre_clean)
        .first()
    )
    if existing:
        existing.activo = 1
        db.flush()
        return existing.id
    row = Medico(nombre=nombre_clean, activo=1, fecha_creacion=datetime.utcnow())
    db.add(row)
    db.flush()
    return row.id


def medico_id_for_usuario_body(
    db: Session,
    rol: str,
    medico_nombre: str | None,
    medico_id: int | None,
    *,
    existing_medico_id: int | None = None,
) -> int | None:
    if rol != "MEDICO":
        return None
    if medico_nombre and medico_nombre.strip():
        nombre_clean = medico_nombre.strip().upper()
        if existing_medico_id:
            med = db.query(Medico).filter(Medico.id == existing_medico_id).first()
            if med:
                med.nombre = nombre_clean
                med.activo = 1
                db.flush()
                return med.id
        return resolve_or_create_medico(db, nombre_clean)
    if medico_id is not None:
        return medico_id
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Debes ingresar el nombre del médico para usuarios con rol MEDICO.",
    )


def build_usuarios_out(db: Session, users: list[Usuario]) -> list[UsuarioOut]:
    if not users:
        return []
    medico_ids = {u.medico_id for u in users if u.medico_id}
    medicos_by_id: dict[int, Medico] = {}
    if medico_ids:
        for m in db.query(Medico).filter(Medico.id.in_(medico_ids)).all():
            medicos_by_id[m.id] = m
    idemed_map = fetch_idemed_by_usernames(db, [u.username for u in users])
    out: list[UsuarioOut] = []
    for u in users:
        key = normalize_username(u.username)
        med = medicos_by_id.get(u.medico_id) if u.medico_id else None
        out.append(
            UsuarioOut(
                id=u.id,
                username=u.username,
                rol=u.rol,
                medico_id=u.medico_id,
                activo=bool(u.activo),
                medico_nombre=med.nombre if med else None,
                idemed=idemed_map.get(key),
                modulos_permitidos=effective_modulos_permitidos(u),
            )
        )
    return out


def build_usuario_out(db: Session, user: Usuario) -> UsuarioOut:
    return build_usuarios_out(db, [user])[0]


def apply_modulos_permitidos_on_save(row: Usuario, rol: str, modulos: list[str] | None) -> None:
    r = (rol or "").strip().upper()
    if r == "ADMIN":
        row.modulos_permitidos = serialize_modulos_permitidos(["*"])
    elif r == "GESTOR":
        row.modulos_permitidos = serialize_modulos_permitidos(modulos or [])
    else:
        row.modulos_permitidos = serialize_modulos_permitidos([])


def apply_usuario_create_fields(
    db: Session,
    row: Usuario,
    *,
    username_clean: str,
    password_hash: str,
    rol: str,
    activo: int,
    medico_nombre: str | None,
    medico_id: int | None,
    modulos_permitidos: list[str] | None = None,
) -> None:
    row.username = username_clean
    row.password_hash = password_hash
    row.rol = rol
    row.activo = activo
    if rol in ("ADMIN", "GESTOR", "PANTALLA", "RECEPCION", "FACTURACION", "AUTORIZACIONES"):
        row.medico_id = None
    elif rol == "MEDICO":
        row.medico_id = medico_id_for_usuario_body(
            db,
            rol,
            medico_nombre,
            medico_id,
            existing_medico_id=row.medico_id,
        )
    else:
        row.medico_id = None
    apply_modulos_permitidos_on_save(row, rol, modulos_permitidos)