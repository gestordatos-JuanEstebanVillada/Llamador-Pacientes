"""Regla única de la «P» en código de ficha (recepción)."""

from __future__ import annotations

import unittest

from app.services.digiturno_service import _codigo_ficha


class _PrioridadStub:
    def __init__(self, nombre: str, nivel_prioridad: int = 50) -> None:
        self.nombre = nombre
        self.nivel_prioridad = nivel_prioridad


class CodigoFichaPrioridadTests(unittest.TestCase):
    def test_general_sin_tiempo_limite_sin_p(self) -> None:
        g = _PrioridadStub("General", 99)
        self.assertEqual(_codigo_ficha("CM", 1, g), "CM1")
        self.assertEqual(_codigo_ficha("A", 12, g), "A12")

    def test_general_con_tiempo_limite_una_p(self) -> None:
        g = _PrioridadStub("General", 99)
        self.assertEqual(_codigo_ficha("CM", 1, g, tiene_tiempo_limite=True), "CMP1")
        self.assertEqual(_codigo_ficha("AC", 3, g, tiene_tiempo_limite=True), "ACP3")

    def test_otra_prioridad_sin_tiempo_limite_una_p(self) -> None:
        d = _PrioridadStub("Discapacitados", 10)
        self.assertEqual(_codigo_ficha("CM", 1, d), "CMP1")
        self.assertEqual(_codigo_ficha("A", 2, d), "AP2")

    def test_doble_prioridad_solo_una_p(self) -> None:
        e = _PrioridadStub("Embarazadas", 8)
        self.assertEqual(_codigo_ficha("CM", 7, e, tiene_tiempo_limite=True), "CMP7")
        self.assertNotIn("PP", _codigo_ficha("CM", 7, e, tiene_tiempo_limite=True))


if __name__ == "__main__":
    unittest.main()