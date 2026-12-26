import type { FlowNodeId } from "./ManualFlowMap";

export type ModalFeature = { icon: string; title: string; detail: string };

export type AdminTab = "llamador" | "digiturno";

export const ADMIN_LLAMADOR_FEATURES: ModalFeature[] = [
  { icon: "📊", title: "Dashboard", detail: "KPIs del día, gráficas de llamados y producción médicos con filtros de fecha, sede y sala." },
  { icon: "🏥", title: "Sedes", detail: "Crear, editar y activar/desactivar sedes de la clínica." },
  { icon: "🧩", title: "Salas", detail: "Gestionar salas asociadas a cada sede." },
  { icon: "🩺", title: "Consultorios", detail: "Alta de consultorios, asignación de médico y visibilidad en pantalla." },
  { icon: "🖥️", title: "Pantallas", detail: "Registrar dispositivos TV, vincular sede/sala y modo de visualización." },
  { icon: "🎬", title: "Video de Pantalla", detail: "Configurar video institucional (YouTube o archivo local) que reproduce la TV." },
  { icon: "👤", title: "Usuarios", detail: "Roles, accesos y módulos permitidos para perfiles GESTOR." },
  { icon: "📋", title: "Auditoría", detail: "Consultar acciones con filtros por usuario, módulo y fecha." },
  { icon: "📡", title: "Ocupación en vivo", detail: "Ver qué médico está en cada consultorio y su agenda del día en tiempo real." },
  { icon: "🔗", title: "Vista Médico", detail: "Atajo al flujo operativo del llamador del médico." },
  { icon: "🔗", title: "Vista Pantalla", detail: "Atajo a la configuración del dispositivo pantalla." },
];

export const ADMIN_DIGITURNO_FEATURES: ModalFeature[] = [
  { icon: "⏱️", title: "Estadísticas y Tiempos", detail: "Indicadores y tiempos por sede/sala en un rango de fechas." },
  { icon: "🛤️", title: "Trazabilidad y Tiempos", detail: "Resumen agregado y detalle por paciente del recorrido del turno." },
  { icon: "📑", title: "Resumen y Tiempos", detail: "Sub-vista de trazabilidad con totales y etapas." },
  { icon: "👥", title: "Trazabilidad por paciente", detail: "Línea de tiempo por ficha o paciente." },
  { icon: "📺", title: "Monitoreo", detail: "Estados en vivo: Disponible, En atención, Con cola sin llamar, En pausa, Desconectado; fichas del día y pausas." },
  { icon: "📈", title: "Producción Facturación", detail: "Productividad de operadores de facturación." },
  { icon: "🛡️", title: "Producción Autorizaciones", detail: "Productividad del módulo de autorizaciones." },
  { icon: "📊", title: "Promedio por Especialidad", detail: "Tiempos promedio agrupados por especialidad." },
  { icon: "🏥", title: "Sedes", detail: "Sedes usadas por Digiturno." },
  { icon: "🧩", title: "Salas", detail: "Salas y pisos asociados al flujo de turnos." },
  { icon: "🔤", title: "Recepción · Letras por piso / sala", detail: "Asignar letras y servicios por piso y sala de recepción." },
  { icon: "🧑‍💼", title: "Gestión de usuarios recepción", detail: "Pedir cédula Sí/No y accesos permitidos a sedes y pisos." },
  { icon: "🪟", title: "Ventanillas", detail: "Quién ocupa cada ventanilla, letras atendidas, auto-llamado cada X segundos." },
  { icon: "🌙", title: "Desactivar AUTO a medianoche", detail: "Barra de reinicio automático del llamado automático al cambiar de día." },
  { icon: "🎯", title: "Asignación de atención", detail: "Qué letras/EPS atiende cada ventanilla por piso." },
  { icon: "#️⃣", title: "Letras por EPS", detail: "Reglas de letra inicial según EPS del paciente." },
  { icon: "🎫", title: "Prioridades", detail: "Catálogo y orden de prioridades en la cola." },
  { icon: "👤", title: "Usuarios", detail: "Roles Recepción, Facturación, Autorizaciones, Pantalla, etc." },
  { icon: "📋", title: "Auditoría", detail: "Registro de acciones del ecosistema Digiturno." },
  { icon: "🔗", title: "Vista Recepción / Facturación / Pantalla", detail: "Accesos directos a las pantallas operativas." },
];

export const RECEPCION_FEATURES: ModalFeature[] = [
  { icon: "🎫", title: "Elegir prioridad", detail: "Seleccionar prioridad del turno antes de emitir la ficha." },
  { icon: "🪪", title: "Consultar cédula", detail: "Búsqueda en solo lectura (Servinte/Oracle) con datos del paciente." },
  { icon: "📇", title: "Datos del paciente", detail: "Sexo, fecha de nacimiento, edad, EPS, citas del día y sede cuando aplica." },
  { icon: "📍", title: "Ver sala / piso mapeado", detail: "Sala o piso sugerido según configuración de recepción." },
  { icon: "🔤", title: "Elegir letra / servicio", detail: "Letra o servicio según reglas de piso y EPS." },
  {
    icon: "🖨️",
    title: "Emitir ficha",
    detail:
      "Generar turno e imprimir ticket: Citas Médicas (letra CM u otra configurada) o Autorización (letra propia del servicio/EPS, ej. AU) si regresa de consulta.",
  },
  { icon: "📅", title: "Histórico del día", detail: "Listado de fichas emitidas en la jornada." },
  { icon: "↔️", title: "Reasignar letra", detail: "Corregir EPS o prioridad en una ficha ya emitida." },
  { icon: "🏢", title: "Reasignar ventanilla / piso", detail: "Mover la ficha a otra sala, piso o ventanilla." },
  { icon: "🔄", title: "Reimprimir", detail: "Volver a imprimir el ticket de una ficha del histórico." },
];

export const FACTURACION_FEATURES: ModalFeature[] = [
  {
    icon: "🪟",
    title: "Ventanillas y letras asignadas",
    detail:
      "Cada ventanilla atiende solo las letras/servicios asignados (ej. Ventanilla 1 · CM Citas Médicas; otra ventanilla o cola · Autorizaciones). Las letras se configuran en Admin.",
  },
  { icon: "⚙️", title: "Configurar sede, piso y ventanilla", detail: "Definir el puesto de trabajo del operador." },
  { icon: "🔀", title: "Cambiar ventanilla", detail: "Mover el operador a otra ventanilla cuando sea necesario." },
  { icon: "📬", title: "Cola en tiempo real", detail: "Turnos entrantes vía WebSocket con orden por prioridad." },
  { icon: "🔴", title: "Notificación de nueva ficha", detail: "Aviso visual en la pestaña del navegador cuando llega un turno (sin sonido forzado)." },
  { icon: "📢", title: "Llamar siguiente", detail: "Llamado manual del próximo paciente en cola." },
  { icon: "⏲️", title: "Llamado automático", detail: "Cuenta regresiva y llamado recurrente según intervalo configurado." },
  { icon: "▶️", title: "Iniciar atención", detail: "Marcar que el paciente está siendo atendido en ventanilla." },
  { icon: "✅", title: "Finalizar", detail: "Cerrar la atención y liberar la ventanilla para el siguiente turno." },
  { icon: "❌", title: "Marcar no asistió / No presentado", detail: "Retirar de cola cuando el paciente no se presenta." },
  { icon: "⏸️", title: "Pausas", detail: "Modo pausa o desconectado sin perder el contexto del puesto." },
  { icon: "📶", title: "Reconexión y retención de ventanilla", detail: "Si cae internet, la ventanilla se retiene y al volver se reengancha sin cambiar puesto." },
  { icon: "📺", title: "Envío a Pantalla TV", detail: "Cada llamado se muestra y anuncia por voz en la pantalla pública." },
];

export const MEDICO_FEATURES: ModalFeature[] = [
  { icon: "🏥", title: "Seleccionar consultorio", detail: "En setup: elegir sede, sala y consultorio del médico." },
  { icon: "📅", title: "Agenda del día", detail: "Listado de citas y pacientes esperados." },
  { icon: "📢", title: "Llamar paciente", detail: "Anunciar al paciente en pantalla y por voz TTS." },
  { icon: "🔁", title: "Re-llamar", detail: "Repetir el llamado si el paciente no escuchó." },
  { icon: "📝", title: "Estados de atención", detail: "Gestionar el ciclo de llamado y atención en consultorio." },
  {
    icon: "📋",
    title: "Orden / autorización",
    detail:
      "Si la consulta requiere autorización, el paciente debe volver a Recepción para un nuevo turno (ficha distinta, cola aparte).",
  },
  { icon: "📺", title: "Pantalla TV y voz", detail: "El llamado del consultorio comparte la misma TV que facturación." },
];

export const PANTALLA_FEATURES: ModalFeature[] = [
  { icon: "🔗", title: "Vincular dispositivo", detail: "Configuración en Vista Pantalla con token de enlace." },
  { icon: "🔀", title: "Modo Llamador / Digiturno / Ambos", detail: "Elegir qué flujos de llamado se muestran." },
  { icon: "🧾", title: "Llamados de Facturación / Autorizaciones", detail: "Ficha y ventanilla en pantalla principal." },
  { icon: "🩺", title: "Llamados del Llamador del Médico", detail: "Paciente y consultorio con origen médico." },
  { icon: "📜", title: "Últimos llamados", detail: "Historial reciente en la parte inferior de la TV." },
  { icon: "🔊", title: "Voz TTS", detail: "Anuncio por síntesis de voz de cada llamado." },
  { icon: "🎬", title: "Video institucional", detail: "Reproduce el video configurado en Admin → Video de Pantalla." },
];

export const MODAL_INTROS: Record<
  FlowNodeId,
  { title: string; summary: string }
> = {
  admin: {
    title: "Admin",
    summary:
      "Panel de configuración con dos modos: Llamador (consultorios y pantallas médicas) y Digiturno (turnos, ventanillas y reportes).",
  },
  recepcion: {
    title: "Recepción",
    summary:
      "Punto de entrada del paciente: prioridad, consulta de cédula en solo lectura y emisión de ficha hacia facturación.",
  },
  facturacion: {
    title: "Facturación / Autorizaciones",
    summary:
      "Operadores en ventanilla: cola en vivo, llamados manuales o automáticos y envío del anuncio a la Pantalla TV.",
  },
  medico: {
    title: "Llamador del Médico",
    summary: "El médico llama desde su consultorio según la agenda del día.",
  },
  pantalla: {
    title: "Pantalla TV",
    summary:
      "Pantalla pública única que recibe llamados de facturación/autorizaciones y del consultorio médico.",
  },
};