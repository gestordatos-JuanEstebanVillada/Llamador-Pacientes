import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db_bootstrap import (
    ensure_digiturno_prod_aut_config_table,
    ensure_digiturno_prod_aut_letras_table,
    ensure_digiturno_turno_doble_prioridad_schema,
    ensure_digiturno_ficha_dia_unique_by_sede,
    ensure_digiturno_ventanilla_llamado_automatico_schema,
    ensure_llamador_usuarios_modulos_permitidos,
    ensure_llamador_usuarios_rol_autorizaciones,
)
from app.routers import (
    admin,
    auth,
    calls,
    dashboard,
    digiturno,
    digiturno_trazabilidad_admin,
    digiturno_produccion_autorizaciones_admin,
    digiturno_promedio_especialidad_admin,
    recepcion_usuarios_admin,
    locations,
    medicos,
    pantallas,
    pantalla_video,
    salas_screen,
    websocket_routes,
)
from app.websocket.manager import sala_manager
from app.websocket.digiturno_ventanilla_presence import digiturno_ventanilla_presence
from app.services.digiturno_ventanilla_notify import (
    disconnect_user_network_presence,
    release_user_ventanillas_full,
)

settings = get_settings()


async def _prune_stale_screens_loop() -> None:
    while True:
        await asyncio.sleep(5)
        try:
            await sala_manager.prune_stale_screens()
        except Exception:
            pass


async def _auto_reset_medianoche_loop() -> None:
    from app.database import SessionLocal
    from app.routers.digiturno import _ensure_daily_auto_reset_y_notificar

    while True:
        await asyncio.sleep(45)
        db = SessionLocal()
        try:
            await _ensure_daily_auto_reset_y_notificar(db)
        except Exception:
            pass
        finally:
            db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_digiturno_ficha_dia_unique_by_sede()
    ensure_digiturno_ventanilla_llamado_automatico_schema()
    ensure_digiturno_turno_doble_prioridad_schema()
    ensure_llamador_usuarios_rol_autorizaciones()
    ensure_llamador_usuarios_modulos_permitidos()
    ensure_digiturno_prod_aut_config_table()
    ensure_digiturno_prod_aut_letras_table()
    digiturno_ventanilla_presence.set_callbacks(
        network_disconnect=disconnect_user_network_presence,
        full_release=release_user_ventanillas_full,
    )
    from app.database import SessionLocal
    from app.routers.digiturno import _ensure_daily_auto_reset_y_notificar

    db_boot = SessionLocal()
    try:
        await _ensure_daily_auto_reset_y_notificar(db_boot)
    finally:
        db_boot.close()
    task = asyncio.create_task(_prune_stale_screens_loop())
    auto_reset_task = asyncio.create_task(_auto_reset_medianoche_loop())
    try:
        yield
    finally:
        auto_reset_task.cancel()
        task.cancel()
        for t in (auto_reset_task, task):
            try:
                await t
            except asyncio.CancelledError:
                pass


app = FastAPI(title="Llamador de Pacientes", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(locations.router)
app.include_router(calls.router)
app.include_router(medicos.router)
app.include_router(salas_screen.router)
app.include_router(pantallas.router)
app.include_router(pantalla_video.public_router)
app.include_router(pantalla_video.admin_router)
app.include_router(pantalla_video.admin_v2_router)
app.include_router(admin.router)
app.include_router(dashboard.router)
app.include_router(digiturno.router)
app.include_router(digiturno_trazabilidad_admin.router)
app.include_router(digiturno_produccion_autorizaciones_admin.router)
app.include_router(digiturno_promedio_especialidad_admin.router)
app.include_router(recepcion_usuarios_admin.router)
app.include_router(websocket_routes.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
