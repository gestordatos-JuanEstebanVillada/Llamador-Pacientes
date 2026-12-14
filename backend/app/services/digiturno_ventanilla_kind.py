"""Discriminación facturación vs recepción en DIGITURNO_VENTANILLAS.NUMERO (sin DDL)."""

from __future__ import annotations

from typing import Literal

RECEPCION_NUMERO_PREFIX = "REC:"

PuestoKind = Literal["facturacion", "recepcion"]


def is_recepcion_numero(numero: str | None) -> bool:
    return (numero or "").strip().upper().startswith(RECEPCION_NUMERO_PREFIX)


def is_facturacion_numero(numero: str | None) -> bool:
    return not is_recepcion_numero(numero)


def recepcion_numero_sql_like() -> str:
    return f"{RECEPCION_NUMERO_PREFIX}%"


def to_recepcion_storage_numero(nombre: str) -> str:
    n = (nombre or "").strip()
    if n.upper().startswith(RECEPCION_NUMERO_PREFIX):
        return n
    return f"{RECEPCION_NUMERO_PREFIX}{n}"


def display_puesto_nombre(numero: str | None) -> str:
    n = (numero or "").strip()
    if n.upper().startswith(RECEPCION_NUMERO_PREFIX):
        return n[len(RECEPCION_NUMERO_PREFIX) :].strip() or n
    return n


def assert_puesto_kind(numero: str | None, expect: PuestoKind) -> None:
    """Valida que el puesto sea de facturación o recepción según el endpoint usado."""
    if expect == "facturacion" and is_recepcion_numero(numero):
        raise ValueError("Use el módulo de asignación de recepción para este puesto.")
    if expect == "recepcion" and not is_recepcion_numero(numero):
        raise ValueError("Use el módulo de asignación de ventanillas para este puesto.")