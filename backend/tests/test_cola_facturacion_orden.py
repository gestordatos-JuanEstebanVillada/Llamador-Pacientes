"""FIFO estricto en cola de facturación (prioritarias y General)."""

from __future__ import annotations

import unittest
from datetime import datetime

from app.services.digiturno_service import ordenar_fichas_cola_facturacion, sort_key_cola_facturacion


class _TurnoStub:
    def __init__(
        self,
        tid: int,
        *,
        fecha_recepcion: datetime,
        prioridad_nombre: str = "General",
        tiene_tiempo_limite: int = 0,
        prioridad_etiqueta: str | None = None,
        codigo_ficha: str = "CM1",
    ) -> None:
        self.id = tid
        self.fecha_recepcion = fecha_recepcion
        self.tiene_tiempo_limite = tiene_tiempo_limite
        self.prioridad_etiqueta = prioridad_etiqueta
        self.codigo_ficha = codigo_ficha
        self.prioridad = type("_P", (), {"nombre": prioridad_nombre})()


class ColaFacturacionOrdenTests(unittest.TestCase):
    def test_prioritarias_fifo_mas_antigua_primero(self) -> None:
        t0 = datetime(2026, 1, 1, 10, 0, 0)
        t1 = datetime(2026, 1, 1, 10, 5, 0)
        a = _TurnoStub(1, fecha_recepcion=t0, prioridad_nombre="Discapacitados", codigo_ficha="CMP1")
        b = _TurnoStub(2, fecha_recepcion=t1, prioridad_nombre="Embarazadas", codigo_ficha="CMP2")
        orden = ordenar_fichas_cola_facturacion([b, a])
        self.assertEqual([x.id for x in orden], [1, 2])

    def test_general_fifo_mas_antigua_primero(self) -> None:
        t0 = datetime(2026, 1, 1, 11, 0, 0)
        t1 = datetime(2026, 1, 1, 11, 3, 0)
        a = _TurnoStub(10, fecha_recepcion=t0, codigo_ficha="CM17")
        b = _TurnoStub(11, fecha_recepcion=t1, codigo_ficha="CM20")
        orden = ordenar_fichas_cola_facturacion([b, a])
        self.assertEqual([x.id for x in orden], [10, 11])

    def test_bloque_prioritarias_sobre_general(self) -> None:
        t_pri = datetime(2026, 1, 1, 12, 0, 0)
        t_gen_ant = datetime(2026, 1, 1, 9, 0, 0)
        t_gen_new = datetime(2026, 1, 1, 13, 0, 0)
        pri = _TurnoStub(
            5,
            fecha_recepcion=t_pri,
            prioridad_nombre="General",
            tiene_tiempo_limite=1,
            codigo_ficha="CMP5",
        )
        gen_old = _TurnoStub(3, fecha_recepcion=t_gen_ant, codigo_ficha="CM3")
        gen_new = _TurnoStub(4, fecha_recepcion=t_gen_new, codigo_ficha="CM4")
        orden = ordenar_fichas_cola_facturacion([gen_new, pri, gen_old])
        self.assertEqual([x.id for x in orden], [5, 3, 4])

    def test_desempate_por_id_mismo_timestamp(self) -> None:
        ts = datetime(2026, 1, 1, 14, 0, 0)
        a = _TurnoStub(7, fecha_recepcion=ts, prioridad_nombre="Discapacitados")
        b = _TurnoStub(8, fecha_recepcion=ts, prioridad_nombre="Embarazadas")
        self.assertLess(sort_key_cola_facturacion(a), sort_key_cola_facturacion(b))


if __name__ == "__main__":
    unittest.main()