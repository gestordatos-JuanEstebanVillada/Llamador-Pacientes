"""Pruebas en memoria: edad (Bogotá) y mapeo CITEAD — sin Oracle."""

from __future__ import annotations

import unittest
from datetime import date

from app.services.digiturno_paciente_service import (
    _edad_anios,
    _mapear_citead,
    _parse_pacnac,
)


class PacnacEdadTests(unittest.TestCase):
    def test_cumpleanos_ya_paso(self) -> None:
        nac = date(1990, 3, 10)
        hoy = date(2026, 6, 1)
        self.assertEqual(_edad_anios(nac, hoy), 36)

    def test_cumpleanos_no_ha_llegado(self) -> None:
        nac = date(1990, 12, 31)
        hoy = date(2026, 1, 15)
        self.assertEqual(_edad_anios(nac, hoy), 35)

    def test_cumpleanos_hoy(self) -> None:
        nac = date(2000, 5, 20)
        hoy = date(2026, 5, 20)
        self.assertEqual(_edad_anios(nac, hoy), 26)

    def test_futuro_invalido(self) -> None:
        self.assertIsNone(_edad_anios(date(2030, 1, 1), date(2026, 1, 1)))

    def test_parse_yyyymmdd_y_nulos(self) -> None:
        self.assertEqual(_parse_pacnac("19850315"), date(1985, 3, 15))
        self.assertIsNone(_parse_pacnac(None))
        self.assertIsNone(_parse_pacnac("00000000"))


class CiteadTests(unittest.TestCase):
    def test_codigos_conocidos(self) -> None:
        self.assertEqual(_mapear_citead("01"), ("01", "Pereira"))
        self.assertEqual(_mapear_citead("03"), ("03", "Cartago"))
        self.assertEqual(_mapear_citead("04"), ("04", "Dosquebradas"))

    def test_sin_cero_inicial(self) -> None:
        self.assertEqual(_mapear_citead("1"), ("01", "Pereira"))
        self.assertEqual(_mapear_citead(" 4 "), ("04", "Dosquebradas"))

    def test_desconocido_y_vacio(self) -> None:
        self.assertEqual(_mapear_citead("99"), ("99", "Sede 99"))
        self.assertEqual(_mapear_citead(""), (None, None))
        self.assertEqual(_mapear_citead(None), (None, None))


if __name__ == "__main__":
    unittest.main()