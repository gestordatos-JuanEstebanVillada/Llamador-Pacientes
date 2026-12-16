"""DDL idempotente solo sobre tablas internas DIGITURNO_ / LLAMADOR_ de la app."""

from sqlalchemy import text

from app.database import SessionLocal


def _oracle_column_exists(db, table: str, column: str) -> bool:
    row = db.execute(
        text(
            """
            SELECT COUNT(*) AS cnt
            FROM USER_TAB_COLUMNS
            WHERE TABLE_NAME = :table_name AND COLUMN_NAME = :column_name
            """
        ),
        {"table_name": table.upper(), "column_name": column.upper()},
    ).scalar()
    return int(row or 0) > 0


def _oracle_table_exists(db, table: str) -> bool:
    row = db.execute(
        text(
            """
            SELECT COUNT(*) FROM USER_TABLES WHERE TABLE_NAME = :table_name
            """
        ),
        {"table_name": table.upper()},
    ).scalar()
    return int(row or 0) > 0


def ensure_digiturno_turno_doble_prioridad_schema() -> None:
    """Columnas internas para doble prioridad (recepción + tiempo límite)."""
    db = SessionLocal()
    try:
        if not _oracle_column_exists(db, "DIGITURNO_TURNOS", "TIENE_TIEMPO_LIMITE"):
            db.execute(
                text(
                    """
                    ALTER TABLE DIGITURNO_TURNOS ADD (
                        TIENE_TIEMPO_LIMITE NUMBER(1) DEFAULT 0 NOT NULL
                    )
                    """
                )
            )
            db.commit()
        if not _oracle_column_exists(db, "DIGITURNO_TURNOS", "PRIORIDAD_ETIQUETA"):
            db.execute(
                text(
                    """
                    ALTER TABLE DIGITURNO_TURNOS ADD (
                        PRIORIDAD_ETIQUETA VARCHAR2(120) NULL
                    )
                    """
                )
            )
            db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def ensure_digiturno_ventanilla_llamado_automatico_schema() -> None:
    db = SessionLocal()
    try:
        if not _oracle_column_exists(db, "DIGITURNO_VENTANILLAS", "LLAMADO_AUTOMATICO"):
            db.execute(
                text(
                    """
                    ALTER TABLE DIGITURNO_VENTANILLAS ADD (
                        LLAMADO_AUTOMATICO NUMBER(1) DEFAULT 0 NOT NULL
                    )
                    """
                )
            )
            db.commit()
        if not _oracle_column_exists(db, "DIGITURNO_VENTANILLAS", "TIEMPO_ESPERA_SEGUNDOS"):
            db.execute(
                text(
                    """
                    ALTER TABLE DIGITURNO_VENTANILLAS ADD (
                        TIEMPO_ESPERA_SEGUNDOS NUMBER(5) DEFAULT 15 NOT NULL
                    )
                    """
                )
            )
            db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def ensure_llamador_usuarios_rol_autorizaciones() -> None:
    """Amplía CK_LLAMADOR_USUARIOS_ROL para permitir AUTORIZACIONES (idempotente)."""
    db = SessionLocal()
    try:
        row = db.execute(
            text(
                """
                SELECT search_condition
                FROM user_constraints
                WHERE table_name = 'LLAMADOR_USUARIOS'
                  AND constraint_name = 'CK_LLAMADOR_USUARIOS_ROL'
                """
            )
        ).scalar()
        if row and "AUTORIZACIONES" in str(row).upper():
            return
        if row is not None:
            db.execute(text("ALTER TABLE LLAMADOR_USUARIOS DROP CONSTRAINT CK_LLAMADOR_USUARIOS_ROL"))
        db.execute(
            text(
                """
                ALTER TABLE LLAMADOR_USUARIOS ADD CONSTRAINT CK_LLAMADOR_USUARIOS_ROL
                CHECK (
                    ROL IN (
                        'ADMIN', 'GESTOR', 'MEDICO', 'PANTALLA',
                        'RECEPCION', 'FACTURACION', 'AUTORIZACIONES'
                    )
                )
                """
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def ensure_digiturno_prod_aut_letras_table() -> None:
    """Letras/prioridades activas en analítica Producción Autorizaciones (solo tablas internas)."""
    db = SessionLocal()
    try:
        created = False
        if not _oracle_table_exists(db, "DIGITURNO_PROD_AUT_LETRAS"):
            db.execute(
                text(
                    """
                    CREATE TABLE DIGITURNO_PROD_AUT_LETRAS (
                        LETRA VARCHAR2(30) PRIMARY KEY,
                        ACTIVA NUMBER(1) DEFAULT 0 NOT NULL,
                        FECHA_ACTUALIZACION TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
                        CONSTRAINT CK_DIG_PROD_AUT_LT_ACT CHECK (ACTIVA IN (0, 1))
                    )
                    """
                )
            )
            db.commit()
            created = True
        from app.services import digiturno_produccion_autorizaciones_service as prod_aut_svc

        prod_aut_svc.seed_prod_aut_letras_inicial(db)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _oracle_unique_constraint_columns(db, constraint_name: str) -> list[str]:
    rows = db.execute(
        text(
            """
            SELECT column_name
            FROM user_cons_columns
            WHERE constraint_name = :cname
            ORDER BY position
            """
        ),
        {"cname": constraint_name.upper()},
    ).fetchall()
    return [str(r[0]).upper() for r in rows]


def ensure_digiturno_ficha_dia_unique_by_sede() -> None:
    """Garantiza unicidad diaria de consecutivo por (SEDE_ID, LETRA_ID, FECHA, NUMERO_FICHA)."""
    expected = ["SEDE_ID", "LETRA_ID", "FECHA_OPERACION", "NUMERO_FICHA"]
    db = SessionLocal()
    try:
        if not _oracle_table_exists(db, "DIGITURNO_TURNOS"):
            return
        cols = _oracle_unique_constraint_columns(db, "UQ_DIGITURNO_FICHA_DIA")
        if cols == expected:
            return
        if cols:
            db.execute(text("ALTER TABLE DIGITURNO_TURNOS DROP CONSTRAINT UQ_DIGITURNO_FICHA_DIA"))
        else:
            legacy = db.execute(
                text(
                    """
                    SELECT c.constraint_name
                    FROM user_constraints c
                    WHERE c.table_name = 'DIGITURNO_TURNOS'
                      AND c.constraint_type = 'U'
                      AND c.constraint_name != 'UQ_DIGITURNO_FICHA_DIA'
                    """
                )
            ).fetchall()
            for (cname,) in legacy:
                legacy_cols = _oracle_unique_constraint_columns(db, str(cname))
                if "NUMERO_FICHA" in legacy_cols and "FECHA_OPERACION" in legacy_cols and "SEDE_ID" not in legacy_cols:
                    db.execute(
                        text(
                            "ALTER TABLE DIGITURNO_TURNOS DROP CONSTRAINT "
                            + str(cname).strip().upper()
                        )
                    )
        db.execute(
            text(
                """
                ALTER TABLE DIGITURNO_TURNOS ADD CONSTRAINT UQ_DIGITURNO_FICHA_DIA
                UNIQUE (SEDE_ID, LETRA_ID, FECHA_OPERACION, NUMERO_FICHA)
                """
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def ensure_llamador_usuarios_modulos_permitidos() -> None:
    """Columna JSON para permisos granulares del rol GESTOR."""
    db = SessionLocal()
    try:
        if not _oracle_column_exists(db, "LLAMADOR_USUARIOS", "MODULOS_PERMITIDOS"):
            db.execute(
                text(
                    """
                    ALTER TABLE LLAMADOR_USUARIOS ADD (
                        MODULOS_PERMITIDOS VARCHAR2(4000) DEFAULT '[]'
                    )
                    """
                )
            )
            db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def ensure_digiturno_prod_aut_config_table() -> None:
    """Tabla interna de metas / overrides — Producción Autorizaciones."""
    db = SessionLocal()
    try:
        if _oracle_table_exists(db, "DIGITURNO_PROD_AUT_CONFIG"):
            return
        db.execute(
            text(
                """
                CREATE TABLE DIGITURNO_PROD_AUT_CONFIG (
                    ID NUMBER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                    ANIO_MES VARCHAR2(7) NOT NULL,
                    USUARIO_ID NUMBER NULL,
                    DIAS_TRABAJO_PRESENCIAL NUMBER(5) DEFAULT 30 NOT NULL,
                    CUMPLIMIENTO_MENSUAL_META NUMBER(12) DEFAULT 1000 NOT NULL,
                    META_TIEMPOS_GESTION_SALA_PCT NUMBER(6,2) DEFAULT 80 NOT NULL,
                    MAYOR_CANTIDAD_TURNOS_OVR NUMBER(12) NULL,
                    DIA_MAYOR_REPORTE_OVR NUMBER(2) NULL,
                    MENOR_CANTIDAD_TURNOS_OVR NUMBER(12) NULL,
                    DIA_MENOR_REPORTE_OVR NUMBER(2) NULL,
                    PROMEDIO_TURNOS_DIA_OVR NUMBER(12,2) NULL,
                    TURNOS_CANCELADOS_OVR NUMBER(12) NULL,
                    PROMEDIO_TURNOS_MES_OVR NUMBER(12,2) NULL,
                    TURNOS_PENDIENTES_META_OVR NUMBER(12) NULL,
                    GESTION_TIEMPOS_ATENCION_PCT_OVR NUMBER(6,2) NULL,
                    ESTADO_GESTION_SALA_OVR VARCHAR2(12) NULL,
                    CUMPLIMIENTO_OPORTUNIDAD_OVR VARCHAR2(12) NULL,
                    FECHA_ACTUALIZACION TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
                    CONSTRAINT FK_DIG_PROD_AUT_USR FOREIGN KEY (USUARIO_ID)
                        REFERENCES LLAMADOR_USUARIOS(ID)
                )
                """
            )
        )
        db.execute(
            text(
                """
                CREATE UNIQUE INDEX UQ_DIG_PROD_AUT_CFG
                ON DIGITURNO_PROD_AUT_CONFIG (ANIO_MES, NVL(USUARIO_ID, -1))
                """
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()