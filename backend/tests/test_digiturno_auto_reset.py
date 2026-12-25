"""Pruebas lógicas de ensure_daily_auto_reset (reloj America/Bogota mockeado)."""

from __future__ import annotations

import unittest
from datetime import date
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.services import digiturno_auto_reset_service as svc


class _Vent:
    def __init__(self, vid: int, *, auto: int = 1, activo: int = 1, secs: int = 15):
        self.id = vid
        self.llamado_automatico = auto
        self.activo = activo
        self.tiempo_espera_segundos = secs


class EnsureDailyAutoResetTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(__file__).resolve().parent / "_tmp_auto_reset"
        self.tmp.mkdir(parents=True, exist_ok=True)
        self.cfg_path = self.tmp / "config.json"
        if self.cfg_path.is_file():
            self.cfg_path.unlink()
        self._patch_path = patch.object(svc, "CONFIG_PATH", self.cfg_path)
        self._patch_path.start()
        self.addCleanup(self._patch_path.stop)
        self.addCleanup(
            lambda: self.cfg_path.unlink(missing_ok=True)  # type: ignore[arg-type]
        )

    def _db_with(self, ventanillas: list[_Vent]) -> MagicMock:
        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = ventanillas
        return db

    @patch("app.services.digiturno_auto_reset_service.registrar_auditoria_sync")
    def test_switch_off_no_reset(self, _aud: MagicMock) -> None:
        self.cfg_path.write_text(
            '{"auto_reset_medianoche_activo": false, "ultimo_reset_auto_fecha": null}',
            encoding="utf-8",
        )
        vent = _Vent(1)
        db = self._db_with([vent])
        with patch.object(svc, "today_bogota", return_value=date(2025, 1, 2)):
            ids = svc.ensure_daily_auto_reset(db)
        self.assertEqual(ids, [])
        self.assertEqual(vent.llamado_automatico, 1)

    @patch("app.services.digiturno_auto_reset_service.registrar_auditoria_sync")
    def test_enable_mid_day_does_not_reset_today(self, _aud: MagicMock) -> None:
        self.cfg_path.write_text(
            '{"auto_reset_medianoche_activo": true, "ultimo_reset_auto_fecha": "2025-01-01"}',
            encoding="utf-8",
        )
        vent = _Vent(1)
        db = self._db_with([vent])
        user = MagicMock()
        with patch.object(svc, "today_bogota", return_value=date(2025, 1, 1)):
            svc.set_auto_reset_medianoche_activo(db, user, True)
        with patch.object(svc, "today_bogota", return_value=date(2025, 1, 1)):
            ids = svc.ensure_daily_auto_reset(db)
        self.assertEqual(ids, [])
        self.assertEqual(vent.llamado_automatico, 1)

    @patch("app.services.digiturno_auto_reset_service.registrar_auditoria_sync")
    def test_midnight_day2_resets_keeps_seconds(self, _aud: MagicMock) -> None:
        self.cfg_path.write_text(
            '{"auto_reset_medianoche_activo": true, "ultimo_reset_auto_fecha": "2025-01-01"}',
            encoding="utf-8",
        )
        vent = _Vent(1, secs=15)
        db = self._db_with([vent])
        with patch.object(svc, "today_bogota", return_value=date(2025, 1, 2)):
            ids = svc.ensure_daily_auto_reset(db)
        self.assertEqual(ids, [1])
        self.assertEqual(vent.llamado_automatico, 0)
        self.assertEqual(vent.tiempo_espera_segundos, 15)
        cfg = svc.get_config()
        self.assertTrue(cfg["auto_reset_medianoche_activo"])
        self.assertEqual(cfg["ultimo_reset_auto_fecha"], "2025-01-02")

    @patch("app.services.digiturno_auto_reset_service.registrar_auditoria_sync")
    def test_same_day_re_enable_not_reset_again(self, _aud: MagicMock) -> None:
        self.cfg_path.write_text(
            '{"auto_reset_medianoche_activo": true, "ultimo_reset_auto_fecha": "2025-01-02"}',
            encoding="utf-8",
        )
        vent = _Vent(1, auto=1)
        db = self._db_with([vent])
        with patch.object(svc, "today_bogota", return_value=date(2025, 1, 2)):
            ids = svc.ensure_daily_auto_reset(db)
        self.assertEqual(ids, [])
        self.assertEqual(vent.llamado_automatico, 1)

    @patch("app.services.digiturno_auto_reset_service.registrar_auditoria_sync")
    def test_catch_up_after_restart(self, _aud: MagicMock) -> None:
        self.cfg_path.write_text(
            '{"auto_reset_medianoche_activo": true, "ultimo_reset_auto_fecha": "2025-01-01"}',
            encoding="utf-8",
        )
        vent = _Vent(1)
        db = self._db_with([vent])
        with patch.object(svc, "today_bogota", return_value=date(2025, 1, 2)):
            ids = svc.ensure_daily_auto_reset(db)
        self.assertEqual(ids, [1])
        self.assertEqual(vent.llamado_automatico, 0)


if __name__ == "__main__":
    unittest.main()