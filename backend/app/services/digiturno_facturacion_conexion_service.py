"""Estado de conexión / pausa del facturador (auditoría + memoria, sin DDL)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from threading import Lock
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.entities import Usuario
from app.services.audit_service import now_bogota, registrar_auditoria_sync

MODULO = "DIGITURNO"
ACCION_INICIO = "DESCONEXION_FACTURACION_INICIO"
ACCION_FIN = "DESCONEXION_FACTURACION_FIN"

_lock = Lock()


@dataclass
class PausaActiva:
    usuario_id: int
    ventanilla_id: int
    sede_id: int
    sala_id: int
    motivo: str | None
    hora_inicio: datetime
    inicio_audit_id: int


_pausa_por_ventanilla: dict[int, PausaActiva] = {}


def _fmt_detalles(**parts: Any) -> str:
    return "|".join(f"{k}={v}" for k, v in parts.items() if v is not None and str(v) != "")


def _parse_detalles(raw: str | None) -> dict[str, str]:
    if not raw:
        return {}
    out: dict[str, str] = {}
    for piece in str(raw).split("|"):
        if "=" not in piece:
            continue
        k, v = piece.split("=", 1)
        out[k.strip()] = v.strip()
    return out


def _int_from_det(d: dict[str, str], key: str) -> int | None:
    v = d.get(key)
    if v is None or not str(v).strip().isdigit():
        return None
    return int(v)


def ventanilla_esta_pausada(ventanilla_id: int | None) -> bool:
    if ventanilla_id is None:
        return False
    with _lock:
        return int(ventanilla_id) in _pausa_por_ventanilla


def get_pausa_ventanilla(ventanilla_id: int) -> PausaActiva | None:
    with _lock:
        return _pausa_por_ventanilla.get(int(ventanilla_id))


def _set_pausa(pausa: PausaActiva) -> None:
    with _lock:
        _pausa_por_ventanilla[int(pausa.ventanilla_id)] = pausa


def _clear_pausa_ventanilla(ventanilla_id: int) -> PausaActiva | None:
    with _lock:
        return _pausa_por_ventanilla.pop(int(ventanilla_id), None)


def cerrar_pausa_abierta(
    db: Session,
    usuario: Usuario | None,
    *,
    ventanilla_id: int | None = None,
    usuario_id: int | None = None,
    motivo_cierre: str = "cierre_automatico",
) -> bool:
    """Cierra la pausa abierta si existe. Devuelve True si había una pausa."""
    pausa: PausaActiva | None = None
    if ventanilla_id is not None:
        pausa = _clear_pausa_ventanilla(ventanilla_id)
    elif usuario_id is not None:
        with _lock:
            for vid, p in list(_pausa_por_ventanilla.items()):
                if p.usuario_id == int(usuario_id):
                    pausa = _pausa_por_ventanilla.pop(vid)
                    break
    if not pausa:
        return False

    fin = now_bogota()
    duracion = max(0, int((fin - pausa.hora_inicio).total_seconds()))
    registrar_auditoria_sync(
        db,
        usuario if usuario and usuario.id == pausa.usuario_id else None,
        MODULO,
        ACCION_FIN,
        _fmt_detalles(
            inicio_id=pausa.inicio_audit_id,
            ventanilla_id=pausa.ventanilla_id,
            sede_id=pausa.sede_id,
            sala_id=pausa.sala_id,
            motivo=pausa.motivo,
            duracion_seg=duracion,
            cierre=motivo_cierre,
        ),
    )
    return True


def establecer_estado_conexion(
    db: Session,
    user: Usuario,
    *,
    ventanilla_id: int,
    sede_id: int,
    sala_id: int,
    desconectado: bool,
    motivo: str | None = None,
) -> dict[str, Any]:
    if desconectado:
        existente = get_pausa_ventanilla(ventanilla_id)
        if existente and existente.usuario_id == user.id:
            return estado_conexion_dict(existente)
        if existente and existente.usuario_id != user.id:
            raise ValueError("Otro facturador tiene una pausa activa en esta ventanilla.")
        inicio = now_bogota()
        audit_id = registrar_auditoria_sync(
            db,
            user,
            MODULO,
            ACCION_INICIO,
            _fmt_detalles(
                ventanilla_id=ventanilla_id,
                sede_id=sede_id,
                sala_id=sala_id,
                motivo=(motivo or "").strip() or "Pausa",
            ),
        )
        pausa = PausaActiva(
            usuario_id=user.id,
            ventanilla_id=ventanilla_id,
            sede_id=sede_id,
            sala_id=sala_id,
            motivo=(motivo or "").strip() or None,
            hora_inicio=inicio,
            inicio_audit_id=audit_id,
        )
        _set_pausa(pausa)
        return estado_conexion_dict(pausa)

    pausa = get_pausa_ventanilla(ventanilla_id)
    if pausa and pausa.usuario_id != user.id:
        raise ValueError("No puede reconectar: la pausa pertenece a otro usuario.")
    cerrar_pausa_abierta(db, user, ventanilla_id=ventanilla_id, motivo_cierre="reconexion_manual")
    return {
        "desconectado": False,
        "motivo": None,
        "hora_inicio": None,
        "ventanilla_id": ventanilla_id,
        "sede_id": sede_id,
        "sala_id": sala_id,
    }


def estado_conexion_dict(pausa: PausaActiva | None) -> dict[str, Any]:
    if not pausa:
        return {
            "desconectado": False,
            "motivo": None,
            "hora_inicio": None,
            "ventanilla_id": None,
            "sede_id": None,
            "sala_id": None,
        }
    return {
        "desconectado": True,
        "motivo": pausa.motivo,
        "hora_inicio": pausa.hora_inicio,
        "ventanilla_id": pausa.ventanilla_id,
        "sede_id": pausa.sede_id,
        "sala_id": pausa.sala_id,
    }


def consultar_estado_conexion(
    db: Session,
    user: Usuario,
    ventanilla_id: int,
) -> dict[str, Any]:
    pausa = get_pausa_ventanilla(ventanilla_id)
    if pausa and pausa.usuario_id == user.id:
        return estado_conexion_dict(pausa)
    if pausa and pausa.usuario_id != user.id:
        return estado_conexion_dict(None) | {"ventanilla_id": ventanilla_id}
    return estado_conexion_dict(None) | {"ventanilla_id": ventanilla_id}


def assert_puede_tomar_nueva_ficha(db: Session, ventanilla_id: int, facturador_id: int) -> None:
    pausa = get_pausa_ventanilla(ventanilla_id)
    if pausa and pausa.usuario_id == facturador_id:
        raise ValueError(
            "Estás en modo desconectado. Activa el switch de conexión para volver a recibir fichas."
        )


def cerrar_pausas_usuario(db: Session, user: Usuario | None, usuario_id: int) -> None:
    cerrar_pausa_abierta(db, user, usuario_id=usuario_id, motivo_cierre="liberacion_puesto")


def parse_desconexiones_auditoria(
    rows: list[dict[str, Any]],
    ventanilla_labels: dict[int, str],
    sede_labels: dict[int, str],
) -> tuple[list[dict[str, Any]], dict[int, list[dict[str, Any]]]]:
    """Arma intervalos INICIO/FIN y agrupa por usuario_id."""
    inicios: dict[int, dict[str, Any]] = {}
    intervalos: list[dict[str, Any]] = []

    for row in sorted(rows, key=lambda r: r.get("fecha") or datetime.min):
        accion = str(row.get("accion") or "").upper()
        det = _parse_detalles(row.get("detalles"))
        uid = row.get("usuario_id")
        if uid is None:
            continue
        uid_i = int(uid)

        if accion == ACCION_INICIO:
            audit_id = int(row["id"])
            inicios[audit_id] = {
                "usuario_id": uid_i,
                "motivo": det.get("motivo"),
                "ventanilla_id": _int_from_det(det, "ventanilla_id"),
                "sede_id": _int_from_det(det, "sede_id"),
                "sala_id": _int_from_det(det, "sala_id"),
                "hora_inicio": row.get("fecha"),
                "inicio_id": audit_id,
            }
        elif accion == ACCION_FIN:
            inicio_id = _int_from_det(det, "inicio_id")
            inicio = inicios.pop(inicio_id, None) if inicio_id else None
            hora_fin = row.get("fecha")
            dur = _int_from_det(det, "duracion_seg")
            if dur is None and inicio and hora_fin:
                hi = inicio.get("hora_inicio")
                if hi and hora_fin:
                    dur = max(0, int((hora_fin - hi).total_seconds()))
            vid = _int_from_det(det, "ventanilla_id") or (inicio or {}).get("ventanilla_id")
            sid = _int_from_det(det, "sede_id") or (inicio or {}).get("sede_id")
            motivo = det.get("motivo") or (inicio or {}).get("motivo")
            intervalos.append(
                {
                    "id": inicio_id or int(row["id"]),
                    "usuario_id": uid_i,
                    "motivo": motivo,
                    "ventanilla_id": vid,
                    "ventanilla": ventanilla_labels.get(vid, str(vid) if vid else ""),
                    "sede": sede_labels.get(sid, ""),
                    "hora_inicio": inicio.get("hora_inicio") if inicio else None,
                    "hora_fin": hora_fin,
                    "duracion_seg": dur or 0,
                    "en_curso": False,
                }
            )

    for inicio_id, ini in inicios.items():
        vid = ini.get("ventanilla_id")
        sid = ini.get("sede_id")
        intervalos.append(
            {
                "id": inicio_id,
                "usuario_id": ini["usuario_id"],
                "motivo": ini.get("motivo"),
                "ventanilla_id": vid,
                "ventanilla": ventanilla_labels.get(vid, str(vid) if vid else ""),
                "sede": sede_labels.get(sid, ""),
                "hora_inicio": ini.get("hora_inicio"),
                "hora_fin": None,
                "duracion_seg": None,
                "en_curso": True,
            }
        )

    by_user: dict[int, list[dict[str, Any]]] = {}
    for it in intervalos:
        by_user.setdefault(int(it["usuario_id"]), []).append(it)

    for lst in by_user.values():
        lst.sort(key=lambda x: x.get("hora_inicio") or datetime.min)

    return intervalos, by_user


def load_desconexiones_rango(
    db: Session,
    start_ts: datetime,
    end_ts: datetime,
    *,
    rol_operador: str | None = None,
) -> list[dict[str, Any]]:
    """Pausas/desconexiones de staff en ventanilla. rol_operador: FACTURACION | AUTORIZACIONES | None (ambos)."""
    rol_sql = "UPPER(TRIM(u.ROL)) IN ('FACTURACION', 'AUTORIZACIONES')"
    if rol_operador:
        r = rol_operador.strip().upper()
        if r == "FACTURACION":
            rol_sql = "UPPER(TRIM(u.ROL)) = 'FACTURACION'"
        elif r == "AUTORIZACIONES":
            rol_sql = "UPPER(TRIM(u.ROL)) = 'AUTORIZACIONES'"
    sql = f"""
    SELECT a.ID AS id, a.USUARIO_ID AS usuario_id, a.ACCION AS accion,
           a.DETALLES AS detalles, a.FECHA AS fecha
    FROM LLAMADOR_AUDITORIA a
    INNER JOIN LLAMADOR_USUARIOS u ON u.ID = a.USUARIO_ID
    WHERE {rol_sql}
      AND a.MODULO = :modulo
      AND a.ACCION IN (:inicio, :fin)
      AND a.FECHA >= :start_ts AND a.FECHA <= :end_ts
    ORDER BY a.FECHA ASC
    """
    return [
        dict(r)
        for r in db.execute(
            text(sql),
            {
                "modulo": MODULO,
                "inicio": ACCION_INICIO,
                "fin": ACCION_FIN,
                "start_ts": start_ts,
                "end_ts": end_ts,
            },
        ).mappings().all()
    ]