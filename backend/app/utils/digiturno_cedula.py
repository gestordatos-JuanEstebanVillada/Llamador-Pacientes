"""Cédula en DIGITURNO_TURNOS (Oracle NOT NULL: cadena vacía se persiste como NULL)."""

from __future__ import annotations

# Valor interno Llamador; no es documento de paciente ni se consulta en ABPAC/CNCIT.
CEDULA_SIN_REGISTRO_STORAGE = "SIN_CEDULA"


def es_cedula_sin_registro_almacenada(cedula: str | None) -> bool:
    s = (cedula or "").strip().upper()
    return not s or s == CEDULA_SIN_REGISTRO_STORAGE


def cedula_para_persistir(raw: str | None) -> str:
    s = (raw or "").strip()
    if not s:
        return CEDULA_SIN_REGISTRO_STORAGE
    return s


def cedula_para_respuesta_api(stored: str | None) -> str:
    if es_cedula_sin_registro_almacenada(stored):
        return ""
    return (stored or "").strip()