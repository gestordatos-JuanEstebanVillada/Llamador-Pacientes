"""Catálogo de módulos del panel Admin (Llamador + Digiturno) y resolución de permisos GESTOR."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Literal

from app.auth.roles import rol_normalizado
from app.models.entities import Usuario

SistemaAdmin = Literal["LLAMADOR", "DIGITURNO"]

CHILD_PARENT_MODULE: dict[str, str] = {
    "trazabilidad-resumen": "trazabilidad",
    "trazabilidad-pacientes": "trazabilidad",
    "ventanillas-gestion": "ventanillas",
    "ventanillas-asignacion": "ventanillas",
}


@dataclass(frozen=True)
class AdminModuleDef:
    modulo_key: str
    nombre: str
    sistema: SistemaAdmin
    categoria: str
    ruta: str


ADMIN_MODULE_CATALOG: tuple[AdminModuleDef, ...] = (
    # Llamador
    AdminModuleDef("dashboard", "Dashboard", "LLAMADOR", "Módulos", "/admin/dashboard"),
    AdminModuleDef("sedes", "Sedes", "LLAMADOR", "Gestión clínica", "/admin/sedes"),
    AdminModuleDef("salas", "Salas", "LLAMADOR", "Gestión clínica", "/admin/salas"),
    AdminModuleDef("consultorios", "Consultorios", "LLAMADOR", "Gestión clínica", "/admin/consultorios"),
    AdminModuleDef("pantallas", "Pantallas", "LLAMADOR", "Dispositivos", "/admin/pantallas"),
    AdminModuleDef("pantalla_video", "Video de Pantalla", "LLAMADOR", "Dispositivos", "/admin/pantalla-video"),
    AdminModuleDef("usuarios", "Usuarios", "LLAMADOR", "Control de accesos", "/admin/usuarios"),
    AdminModuleDef("auditoria", "Auditoría", "LLAMADOR", "Reportes", "/admin/auditoria"),
    AdminModuleDef("ocupacion_vivo", "Ocupación en vivo", "LLAMADOR", "Reportes", "/admin/ocupacion-vivo"),
    AdminModuleDef("vista-medico", "Vista Médico", "LLAMADOR", "Operación", "/medico/setup"),
    AdminModuleDef("vista-pantalla", "Vista Pantalla", "LLAMADOR", "Operación", "/pantalla/setup"),
    # Digiturno — analítica
    AdminModuleDef(
        "estadisticas",
        "Estadísticas y Tiempos",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/estadisticas",
    ),
    AdminModuleDef(
        "trazabilidad",
        "Trazabilidad y Tiempos",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/trazabilidad",
    ),
    AdminModuleDef(
        "trazabilidad-resumen",
        "Resumen y Tiempos",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/trazabilidad/resumen",
    ),
    AdminModuleDef(
        "trazabilidad-pacientes",
        "Trazabilidad por paciente",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/trazabilidad/pacientes",
    ),
    AdminModuleDef(
        "produccion-facturacion",
        "Producción Facturación",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/produccion-facturacion",
    ),
    AdminModuleDef(
        "produccion-autorizaciones",
        "Producción Autorizaciones",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/produccion-autorizaciones",
    ),
    AdminModuleDef(
        "promedio-especialidad",
        "Promedio por Especialidad",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/promedio-especialidad",
    ),
    AdminModuleDef(
        "monitoreo",
        "Monitoreo",
        "DIGITURNO",
        "Tiempos y analítica",
        "/admin/digiturno/monitoreo",
    ),
  # Digiturno — estructura
    AdminModuleDef("digiturno-sedes", "Sedes", "DIGITURNO", "Gestión clínica", "/admin/digiturno/sedes"),
    AdminModuleDef("digiturno-salas", "Salas", "DIGITURNO", "Gestión clínica", "/admin/digiturno/salas"),
    AdminModuleDef("recepcion-admin", "Recepción", "DIGITURNO", "Configuración Digiturno", "/admin/digiturno/recepcion/asignacion"),
    AdminModuleDef(
        "ventanillas",
        "Ventanillas",
        "DIGITURNO",
        "Configuración Digiturno",
        "/admin/digiturno/ventanillas",
    ),
    AdminModuleDef(
        "ventanillas-gestion",
        "Gestión de ventanillas",
        "DIGITURNO",
        "Configuración Digiturno",
        "/admin/digiturno/ventanillas",
    ),
    AdminModuleDef(
        "ventanillas-asignacion",
        "Asignación de atención",
        "DIGITURNO",
        "Configuración Digiturno",
        "/admin/digiturno/ventanillas/asignacion",
    ),
    AdminModuleDef("letras", "Letras por EPS", "DIGITURNO", "Configuración Digiturno", "/admin/digiturno/letras"),
    AdminModuleDef("prioridades", "Prioridades", "DIGITURNO", "Configuración Digiturno", "/admin/digiturno/prioridades"),
    AdminModuleDef(
        "usuarios-digiturno",
        "Usuarios",
        "DIGITURNO",
        "Gestión de usuarios",
        "/admin/digiturno/usuarios",
    ),
    AdminModuleDef(
        "digiturno-auditoria",
        "Auditoría",
        "DIGITURNO",
        "Auditoría y control",
        "/admin/digiturno/auditoria",
    ),
    AdminModuleDef("recepcion", "Vista Recepción", "DIGITURNO", "Operación", "/recepcion"),
    AdminModuleDef("facturacion", "Vista Facturación", "DIGITURNO", "Operación", "/facturacion"),
    AdminModuleDef(
        "vista-pantalla-digiturno",
        "Vista Pantalla",
        "DIGITURNO",
        "Operación",
        "/pantalla/setup",
    ),
)

_CATALOG_BY_KEY = {m.modulo_key: m for m in ADMIN_MODULE_CATALOG}

# Prefijos API → claves de módulo (el GESTOR debe tener al menos una).
_API_PREFIX_TO_MODULE_KEYS: list[tuple[str, frozenset[str]]] = [
    ("/api/admin/llamador/video", frozenset({"pantalla_video"})),
    ("/api/admin/pantalla-video", frozenset({"pantalla_video"})),
    ("/api/admin/digiturno/trazabilidad/pacientes", frozenset({"trazabilidad-pacientes", "trazabilidad"})),
    ("/api/admin/digiturno/trazabilidad/resumen", frozenset({"trazabilidad-resumen", "trazabilidad"})),
    ("/api/admin/digiturno/trazabilidad", frozenset({"trazabilidad", "trazabilidad-resumen", "trazabilidad-pacientes"})),
    ("/api/admin/digiturno/produccion-autorizaciones", frozenset({"produccion-autorizaciones"})),
    ("/api/admin/digiturno/promedio-especialidad", frozenset({"promedio-especialidad"})),
    ("/api/digiturno/analitica/produccion-facturacion", frozenset({"produccion-facturacion"})),
    ("/api/digiturno/estadisticas", frozenset({"estadisticas"})),
    ("/api/admin/dashboard", frozenset({"dashboard"})),
    ("/api/dashboard", frozenset({"dashboard"})),
    ("/api/admin/consultorios/en-vivo", frozenset({"ocupacion_vivo"})),
    ("/api/admin/ocupacion-vivo", frozenset({"ocupacion_vivo"})),
    ("/api/admin/auditoria", frozenset({"auditoria", "digiturno-auditoria"})),
    ("/api/admin/usuarios", frozenset({"usuarios", "usuarios-digiturno"})),
    ("/api/admin/medicos", frozenset({"dashboard", "consultorios", "ocupacion_vivo"})),
    ("/api/admin/consultorios", frozenset({"consultorios"})),
    ("/api/admin/pantallas", frozenset({"pantallas"})),
    ("/api/admin/sedes", frozenset({"sedes", "digiturno-sedes"})),
    ("/api/admin/salas", frozenset({"salas", "digiturno-salas"})),
    ("/api/digiturno/admin/asignacion-ventanillas", frozenset({"ventanillas-asignacion", "ventanillas"})),
    ("/api/digiturno/admin/ventanillas", frozenset({"ventanillas-asignacion", "ventanillas"})),
    ("/api/digiturno/ventanillas", frozenset({"ventanillas-gestion", "ventanillas"})),
    ("/api/digiturno/admin/recepciones", frozenset({"recepcion-admin"})),
    ("/api/digiturno/admin/asignacion-recepciones", frozenset({"recepcion-admin"})),
    ("/api/digiturno/admin/salas", frozenset({"recepcion-admin", "letras"})),
    ("/api/digiturno/admin/letras", frozenset({"letras"})),
    ("/api/digiturno/admin/prioridades", frozenset({"prioridades"})),
    ("/api/digiturno/prioridades", frozenset({"prioridades"})),
    ("/api/digiturno/letras", frozenset({"letras"})),
]
_API_PREFIX_TO_MODULE_KEYS.sort(key=lambda x: len(x[0]), reverse=True)


def catalog_for_api() -> list[dict[str, str]]:
    return [
        {
            "modulo_key": m.modulo_key,
            "nombre": m.nombre,
            "sistema": m.sistema,
            "categoria": m.categoria,
            "ruta": m.ruta,
        }
        for m in ADMIN_MODULE_CATALOG
    ]


def parse_modulos_permitidos_raw(raw: str | None) -> list[str]:
    if not raw or not str(raw).strip():
        return []
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if not isinstance(parsed, list):
        return []
    out: list[str] = []
    for item in parsed:
        if isinstance(item, str) and item.strip():
            key = item.strip()
            if key == "*" or key in _CATALOG_BY_KEY:
                out.append(key)
    return out


def serialize_modulos_permitidos(keys: list[str] | None) -> str:
    if not keys:
        return "[]"
    clean: list[str] = []
    for k in keys:
        if not isinstance(k, str):
            continue
        key = k.strip()
        if key == "*" or key in _CATALOG_BY_KEY:
            clean.append(key)
    return json.dumps(clean, ensure_ascii=False)


def effective_modulos_permitidos(user: Usuario) -> list[str]:
    rol = rol_normalizado(user.rol)
    if rol == "ADMIN":
        return ["*"]
    if rol != "GESTOR":
        return []
    return parse_modulos_permitidos_raw(getattr(user, "modulos_permitidos", None))


def _module_set(user: Usuario) -> set[str]:
    return set(effective_modulos_permitidos(user))


def gestor_has_module(user: Usuario, modulo_key: str) -> bool:
    rol = rol_normalizado(user.rol)
    if rol == "ADMIN":
        return True
    if rol != "GESTOR":
        return False
    modules = _module_set(user)
    if "*" in modules:
        return True
    if modulo_key in modules:
        return True
    parent = CHILD_PARENT_MODULE.get(modulo_key)
    return parent is not None and parent in modules


def gestor_has_any_module(user: Usuario, modulo_keys: frozenset[str]) -> bool:
    if rol_normalizado(user.rol) == "ADMIN":
        return True
    if rol_normalizado(user.rol) != "GESTOR":
        return False
    return any(gestor_has_module(user, k) for k in modulo_keys)


def module_keys_for_api_path(path: str) -> frozenset[str] | None:
    for prefix, keys in _API_PREFIX_TO_MODULE_KEYS:
        if path == prefix or path.startswith(prefix + "/"):
            return keys
    if path.startswith("/api/admin"):
        return frozenset({"dashboard"})
    return None


def assert_gestor_api_access(user: Usuario, path: str) -> None:
    rol = rol_normalizado(user.rol)
    if rol != "GESTOR":
        return
    keys = module_keys_for_api_path(path)
    if keys is None:
        return
    if not gestor_has_any_module(user, keys):
        from fastapi import HTTPException, status

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permiso para acceder a este módulo",
        )


def require_admin_module(modulo_key: str):
    from fastapi import Depends, HTTPException, status

    from app.auth.deps import get_current_user

    def _dep(user: Usuario = Depends(get_current_user)) -> Usuario:
        rol = rol_normalizado(user.rol)
        if rol == "ADMIN":
            return user
        if rol == "GESTOR" and gestor_has_module(user, modulo_key):
            return user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tienes permiso para acceder a este módulo",
        )

    return _dep


def primera_ruta_modulo(catalog_key: str) -> str | None:
    m = _CATALOG_BY_KEY.get(catalog_key)
    return m.ruta if m else None