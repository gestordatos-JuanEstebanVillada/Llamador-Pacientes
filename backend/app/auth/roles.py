"""Roles compartidos para autorización (valores en BD en mayúsculas)."""

from __future__ import annotations

FACTURACION_PANEL_ROLES: frozenset[str] = frozenset({"FACTURACION", "AUTORIZACIONES", "ADMIN"})

FACTURACION_STAFF_ROLES: frozenset[str] = frozenset({"FACTURACION", "AUTORIZACIONES"})

# Fragmento SQL para filtrar usuarios operativos de ventanilla (sin ADMIN).
SQL_USUARIO_ROL_FACTURACION_STAFF = "UPPER(TRIM(u.ROL)) IN ('FACTURACION', 'AUTORIZACIONES')"

SQL_USUARIO_ROL_FACTURACION = "UPPER(TRIM(u.ROL)) = 'FACTURACION'"

SQL_USUARIO_ROL_AUTORIZACIONES = "UPPER(TRIM(u.ROL)) = 'AUTORIZACIONES'"


def rol_normalizado(rol: str | None) -> str:
    return (rol or "").strip().upper()


def es_rol_facturacion(rol: str | None) -> bool:
    return rol_normalizado(rol) == "FACTURACION"


def es_rol_autorizaciones(rol: str | None) -> bool:
    return rol_normalizado(rol) == "AUTORIZACIONES"


def sql_filtro_rol_usuario(alias: str, rol: str) -> str:
    """Fragmento SQL seguro para alias de LLAMADOR_USUARIOS (solo FACTURACION / AUTORIZACIONES)."""
    r = rol_normalizado(rol)
    if r == "FACTURACION":
        return f"UPPER(TRIM({alias}.ROL)) = 'FACTURACION'"
    if r == "AUTORIZACIONES":
        return f"UPPER(TRIM({alias}.ROL)) = 'AUTORIZACIONES'"
    raise ValueError("rol inválido")