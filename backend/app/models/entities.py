from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Sede(Base):
    __tablename__ = "LLAMADOR_SEDES"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column("NOMBRE", String(200))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)

    salas: Mapped[list["Sala"]] = relationship(back_populates="sede")


class Sala(Base):
    __tablename__ = "LLAMADOR_SALAS"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    sede_id: Mapped[int] = mapped_column("SEDE_ID", ForeignKey("LLAMADOR_SEDES.ID"))
    nombre: Mapped[str] = mapped_column("NOMBRE", String(200))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)

    sede: Mapped["Sede"] = relationship(back_populates="salas")
    consultorios: Mapped[list["Consultorio"]] = relationship(back_populates="sala")
    pantalla: Mapped["Pantalla | None"] = relationship(back_populates="sala", uselist=False)


class Consultorio(Base):
    __tablename__ = "LLAMADOR_CONSULTORIOS"
    __table_args__ = (
        UniqueConstraint("SALA_ID", "NUMERO", name="UQ_LLAMADOR_CONSULTORIO_SALA_NUMERO"),
    )

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    sala_id: Mapped[int] = mapped_column("SALA_ID", ForeignKey("LLAMADOR_SALAS.ID"))
    numero: Mapped[str] = mapped_column("NUMERO", String(50))
    descripcion: Mapped[str | None] = mapped_column("DESCRIPCION", String(500))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)

    sala: Mapped["Sala"] = relationship(back_populates="consultorios", lazy="joined")


class Pantalla(Base):
    __tablename__ = "LLAMADOR_PANTALLAS"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    sala_id: Mapped[int] = mapped_column("SALA_ID", ForeignKey("LLAMADOR_SALAS.ID"), unique=True)
    nombre: Mapped[str] = mapped_column("NOMBRE", String(200))
    codigo: Mapped[str] = mapped_column("CODIGO", String(100), unique=True)
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)
    modo_visualizacion: Mapped[str] = mapped_column(
        "MODO_VISUALIZACION", String(20), default="LLAMADOR"
    )

    sala: Mapped["Sala"] = relationship(back_populates="pantalla")
    llamadas: Mapped[list["Llamada"]] = relationship(back_populates="pantalla")


class Medico(Base):
    __tablename__ = "LLAMADOR_MEDICOS"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column("NOMBRE", String(200))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)


class Usuario(Base):
    __tablename__ = "LLAMADOR_USUARIOS"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    username: Mapped[str] = mapped_column("USERNAME", String(100), unique=True)
    password_hash: Mapped[str] = mapped_column("PASSWORD_HASH", String(255))
    rol: Mapped[str] = mapped_column("ROL", String(20))
    medico_id: Mapped[int | None] = mapped_column("MEDICO_ID", ForeignKey("LLAMADOR_MEDICOS.ID"))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)
    modulos_permitidos: Mapped[str | None] = mapped_column(
        "MODULOS_PERMITIDOS", String(4000), nullable=True, default="[]"
    )


class Auditoria(Base):
    __tablename__ = "LLAMADOR_AUDITORIA"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(
        "USUARIO_ID", ForeignKey("LLAMADOR_USUARIOS.ID"), nullable=True
    )
    nombre_usuario: Mapped[str] = mapped_column("NOMBRE_USUARIO", String(200))
    rol_usuario: Mapped[str] = mapped_column("ROL_USUARIO", String(20))
    modulo: Mapped[str] = mapped_column("MODULO", String(30))
    accion: Mapped[str] = mapped_column("ACCION", String(50))
    detalles: Mapped[str | None] = mapped_column("DETALLES", String(4000))
    fecha: Mapped[datetime] = mapped_column("FECHA", DateTime)


class Llamada(Base):
    __tablename__ = "LLAMADOR_LLAMADAS"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    pantalla_id: Mapped[int] = mapped_column("PANTALLA_ID", ForeignKey("LLAMADOR_PANTALLAS.ID"))
    consultorio_id: Mapped[int] = mapped_column(
        "CONSULTORIO_ID", ForeignKey("LLAMADOR_CONSULTORIOS.ID")
    )
    medico_id: Mapped[int | None] = mapped_column("MEDICO_ID", ForeignKey("LLAMADOR_MEDICOS.ID"))
    paciente_nombre: Mapped[str] = mapped_column("PACIENTE_NOMBRE", String(300))
    estado: Mapped[str] = mapped_column("ESTADO", String(20))
    fecha_llamada: Mapped[datetime] = mapped_column("FECHA_LLAMADA", DateTime)
    fecha_expiracion: Mapped[datetime] = mapped_column("FECHA_EXPIRACION", DateTime)
    fecha_finalizacion: Mapped[datetime | None] = mapped_column("FECHA_FINALIZACION", DateTime)

    pantalla: Mapped["Pantalla"] = relationship(back_populates="llamadas")
    consultorio: Mapped["Consultorio"] = relationship()
    medico: Mapped["Medico | None"] = relationship()


class DigiturnoPrioridad(Base):
    __tablename__ = "DIGITURNO_PRIORIDADES"

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    nombre: Mapped[str] = mapped_column("NOMBRE", String(150))
    nivel_prioridad: Mapped[int] = mapped_column("NIVEL_PRIORIDAD", Integer)
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)


class DigiturnoLetraAtencion(Base):
    __tablename__ = "DIGITURNO_LETRAS_ATENCION"
    __table_args__ = (UniqueConstraint("LETRA", name="UQ_DIGITURNO_LETRA_GLOBAL"),)

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    sede_id: Mapped[int | None] = mapped_column("SEDE_ID", ForeignKey("LLAMADOR_SEDES.ID"), nullable=True)
    letra: Mapped[str] = mapped_column("LETRA", String(10))
    nombre_eps: Mapped[str] = mapped_column("NOMBRE_EPS", String(200))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)

    sede: Mapped["Sede"] = relationship()


class DigiturnoVentanilla(Base):
    __tablename__ = "DIGITURNO_VENTANILLAS"
    __table_args__ = (UniqueConstraint("SALA_ID", "NUMERO", name="UQ_DIGITURNO_VENT_SALA_NUM"),)

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    sala_id: Mapped[int] = mapped_column("SALA_ID", ForeignKey("LLAMADOR_SALAS.ID"))
    numero: Mapped[str] = mapped_column("NUMERO", String(50))
    descripcion: Mapped[str | None] = mapped_column("DESCRIPCION", String(300))
    usuario_actual_id: Mapped[int | None] = mapped_column(
        "USUARIO_ACTUAL_ID", ForeignKey("LLAMADOR_USUARIOS.ID")
    )
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    llamado_automatico: Mapped[int] = mapped_column("LLAMADO_AUTOMATICO", Integer, default=0)
    tiempo_espera_segundos: Mapped[int] = mapped_column("TIEMPO_ESPERA_SEGUNDOS", Integer, default=15)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)

    sala: Mapped["Sala"] = relationship()
    usuario_actual: Mapped["Usuario | None"] = relationship()
    letras_asignadas: Mapped[list["DigiturnoVentanillaLetra"]] = relationship(
        back_populates="ventanilla"
    )


class DigiturnoVentanillaLetra(Base):
    __tablename__ = "DIGITURNO_VENTANILLA_LETRAS"
    __table_args__ = (
        UniqueConstraint("VENTANILLA_ID", "LETRA_ID", name="UQ_DIGITURNO_VENT_LETRA"),
    )

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    ventanilla_id: Mapped[int] = mapped_column(
        "VENTANILLA_ID", ForeignKey("DIGITURNO_VENTANILLAS.ID")
    )
    letra_id: Mapped[int] = mapped_column("LETRA_ID", ForeignKey("DIGITURNO_LETRAS_ATENCION.ID"))
    activo: Mapped[int] = mapped_column("ACTIVO", Integer, default=1)
    fecha_creacion: Mapped[datetime] = mapped_column("FECHA_CREACION", DateTime)

    ventanilla: Mapped["DigiturnoVentanilla"] = relationship(back_populates="letras_asignadas")
    letra: Mapped["DigiturnoLetraAtencion"] = relationship()


class DigiturnoTurno(Base):
    __tablename__ = "DIGITURNO_TURNOS"
    __table_args__ = (
        UniqueConstraint(
            "SEDE_ID", "LETRA_ID", "FECHA_OPERACION", "NUMERO_FICHA", name="UQ_DIGITURNO_FICHA_DIA"
        ),
    )

    id: Mapped[int] = mapped_column("ID", Integer, primary_key=True)
    sede_id: Mapped[int] = mapped_column("SEDE_ID", ForeignKey("LLAMADOR_SEDES.ID"))
    sala_id: Mapped[int] = mapped_column("SALA_ID", ForeignKey("LLAMADOR_SALAS.ID"))
    letra_id: Mapped[int] = mapped_column("LETRA_ID", ForeignKey("DIGITURNO_LETRAS_ATENCION.ID"))
    prioridad_id: Mapped[int] = mapped_column("PRIORIDAD_ID", ForeignKey("DIGITURNO_PRIORIDADES.ID"))
    fecha_operacion: Mapped[date] = mapped_column("FECHA_OPERACION", Date)
    numero_ficha: Mapped[int] = mapped_column("NUMERO_FICHA", Integer)
    codigo_ficha: Mapped[str] = mapped_column("CODIGO_FICHA", String(30))
    paciente_cedula: Mapped[str] = mapped_column("PACIENTE_CEDULA", String(50))
    paciente_nombre: Mapped[str | None] = mapped_column("PACIENTE_NOMBRE", String(300))
    ventanilla_id: Mapped[int | None] = mapped_column(
        "VENTANILLA_ID", ForeignKey("DIGITURNO_VENTANILLAS.ID")
    )
    recepcionista_id: Mapped[int | None] = mapped_column(
        "RECEPCIONISTA_ID", ForeignKey("LLAMADOR_USUARIOS.ID")
    )
    facturador_id: Mapped[int | None] = mapped_column(
        "FACTURADOR_ID", ForeignKey("LLAMADOR_USUARIOS.ID")
    )
    llamada_medica_id: Mapped[int | None] = mapped_column(
        "LLAMADA_MEDICA_ID", ForeignKey("LLAMADOR_LLAMADAS.ID")
    )
    medico_id: Mapped[int | None] = mapped_column("MEDICO_ID", ForeignKey("LLAMADOR_MEDICOS.ID"))
    estado: Mapped[str] = mapped_column("ESTADO", String(30))
    fecha_recepcion: Mapped[datetime] = mapped_column("FECHA_RECEPCION", DateTime)
    fecha_llamado_fact: Mapped[datetime | None] = mapped_column("FECHA_LLAMADO_FACT", DateTime)
    fecha_inicio_fact: Mapped[datetime | None] = mapped_column("FECHA_INICIO_FACT", DateTime)
    fecha_fin_fact: Mapped[datetime | None] = mapped_column("FECHA_FIN_FACT", DateTime)
    fecha_llamado_medico: Mapped[datetime | None] = mapped_column("FECHA_LLAMADO_MEDICO", DateTime)
    fecha_finalizacion: Mapped[datetime | None] = mapped_column("FECHA_FINALIZACION", DateTime)
    fecha_expiracion_tv: Mapped[datetime | None] = mapped_column("FECHA_EXPIRACION_TV", DateTime)
    observaciones: Mapped[str | None] = mapped_column("OBSERVACIONES", String(1000))
    tiene_tiempo_limite: Mapped[int] = mapped_column("TIENE_TIEMPO_LIMITE", Integer, default=0)
    prioridad_etiqueta: Mapped[str | None] = mapped_column("PRIORIDAD_ETIQUETA", String(120))

    letra: Mapped["DigiturnoLetraAtencion"] = relationship()
    prioridad: Mapped["DigiturnoPrioridad"] = relationship()
    ventanilla: Mapped["DigiturnoVentanilla | None"] = relationship()
