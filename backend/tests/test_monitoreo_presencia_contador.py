"""Contador Monitoreo: no arrastrar fin de atención de sesión anterior."""

from __future__ import annotations

import unittest
from datetime import datetime
from unittest.mock import MagicMock

from app.models.entities import DigiturnoTurno
from app.services import digiturno_monitoreo_service as mon
from app.utils.timezone import BOGOTA_TZ


def _turno_fin(when: datetime, user_id: int = 1) -> DigiturnoTurno:
    t = MagicMock(spec=DigiturnoTurno)
    t.fecha_fin_fact = when
    t.estado = "FINALIZADO"
    t.facturador_id = user_id
    return t


class MomentoQuedoLibreTests(unittest.TestCase):
    def test_sin_ancla_no_arrastra_fines_viejos(self) -> None:
        now = datetime(2025, 1, 2, 10, 0, 0, tzinfo=BOGOTA_TZ)
        fin_viejo = datetime(2025, 1, 2, 8, 30, 0, tzinfo=BOGOTA_TZ)
        libre = mon._momento_quedo_libre([_turno_fin(fin_viejo)], [], None, now)
        self.assertEqual(libre.replace(tzinfo=None), now.replace(tzinfo=None))

    def test_con_ancla_sesion_usa_solo_fines_posteriores(self) -> None:
        now = datetime(2025, 1, 2, 10, 0, 0, tzinfo=BOGOTA_TZ)
        sesion = datetime(2025, 1, 2, 9, 0, 0, tzinfo=BOGOTA_TZ)
        fin_antes = datetime(2025, 1, 2, 8, 30, 0, tzinfo=BOGOTA_TZ)
        fin_despues = datetime(2025, 1, 2, 9, 30, 0, tzinfo=BOGOTA_TZ)
        libre = mon._momento_quedo_libre(
            [_turno_fin(fin_antes), _turno_fin(fin_despues)],
            [],
            sesion,
            now,
        )
        self.assertEqual(libre, fin_despues.replace(tzinfo=None))


if __name__ == "__main__":
    unittest.main()