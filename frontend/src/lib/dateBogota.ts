export const BOGOTA_TZ = "America/Bogota";

/** Fecha de hoy en Bogotá (YYYY-MM-DD). */
export function todayIsoBogota(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BOGOTA_TZ }).format(new Date());
}

/** Alias explícito para módulos de analítica (America/Bogota). */
export function getFechaHoyColombia(): string {
  return todayIsoBogota();
}

/** Primer día del mes actual en Bogotá (YYYY-MM-DD). */
export function startOfMonthIsoBogota(): string {
  const today = todayIsoBogota();
  return `${today.slice(0, 7)}-01`;
}

/** Mes actual en Bogotá (`YYYY-MM`). */
export function mesActualColombia(): string {
  return todayIsoBogota().slice(0, 7);
}

/** Último día calendario de `YYYY-MM` como `YYYY-MM-DD`. */
export function ultimoDiaMesIso(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return yyyyMm;
  const lastDay = diasEnMesFromYyyyMm(yyyyMm);
  return `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

/** Cantidad de días calendario del mes `YYYY-MM` (28–31). */
export function diasEnMesFromYyyyMm(yyyyMm: string): number {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return 31;
  return new Date(Date.UTC(y, m, 0, 12, 0, 0)).getUTCDate();
}

/** Etiqueta legible del mes de análisis, p. ej. `Diciembre 2026`. */
export function etiquetaMesAnalisis(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  if (!y || !m) return yyyyMm;
  const noonUtc = new Date(Date.UTC(y, m - 1, 1, 12, 0, 0));
  const raw = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: BOGOTA_TZ }).format(
    noonUtc,
  );
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Hace ~3 meses calendario desde hoy en Bogotá (YYYY-MM-DD). */
export function threeMonthsAgoIsoBogota(): string {
  const [y, m, d] = todayIsoBogota().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCMonth(dt.getUTCMonth() - 3);
  return new Intl.DateTimeFormat("en-CA", { timeZone: BOGOTA_TZ }).format(dt);
}

/** Fecha corta `DD/MM/YYYY` desde YYYY-MM-DD (America/Bogota). */
export function formatFechaCorta(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(noonUtc);
}

/** Título largo: "lunes, 26 de octubre de 2026" desde YYYY-MM-DD. */
export function formatLongDateFromIso(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(noonUtc);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/** Timestamps naive UTC del backend (llamadas médicas) → hora Colombia AM/PM. */
export function parseBackendUtc(iso: string): Date {
  const normalized = iso.trim().replace(" ", "T");
  if (normalized.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(normalized)) {
    return new Date(normalized);
  }
  return new Date(`${normalized}Z`);
}

/**
 * Digiturno / Recepción: TIMESTAMP naive guardado como hora de pared en Colombia (no UTC).
 * Si el ISO ya trae offset (p. ej. -05:00) o Z, se respeta tal cual.
 */
export function parseDigiturnoTimestamp(iso: string): Date {
  const normalized = iso.trim().replace(" ", "T");
  if (normalized.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(normalized)) {
    return new Date(normalized);
  }
  return new Date(`${normalized}-05:00`);
}

export function formatTimeBogota(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TZ,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parseBackendUtc(iso));
}

/** Hora de emisión de ficha en Recepción (America/Bogota, 12 h). */
export function formatDigiturnoTimeBogota(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TZ,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parseDigiturnoTimestamp(iso));
}

/** Fecha y hora de ficha en Recepción: `YYYY-MM-DD HH:mm` (Bogotá, 24 h). */
export function formatDigiturnoDateTimeBogota(iso: string): string {
  const d = parseDigiturnoTimestamp(iso);
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: BOGOTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BOGOTA_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${ymd} ${hour}:${minute}`;
}

/** Fecha y hora con segundos en Bogotá: `YYYY-MM-DD HH:mm:ss` (24 h). */
export function formatDigiturnoDateTimeSecondsBogota(iso: string): string {
  const d = parseDigiturnoTimestamp(iso);
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: BOGOTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BOGOTA_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const second = parts.find((p) => p.type === "second")?.value ?? "00";
  return `${ymd} ${hour}:${minute}:${second}`;
}

export function formatHourLabelBogota(hour: number): string {
  const hh = String(hour).padStart(2, "0");
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: BOGOTA_TZ,
    hour: "numeric",
    hour12: true,
  }).format(new Date(`2000-01-01T${hh}:00:00-05:00`));
}

export type BogotaFechaHoraParts = {
  /** Clave ordenable `YYYY-MM-DD` en America/Bogota. */
  dayKey: string;
  /** `DD/MM/YYYY` */
  fecha: string;
  anio: number;
  mes: number;
  dia: number;
  /** `HH:mm:ss` 24h */
  hora: string;
};

/** Partes de fecha/hora en zona America/Bogota a partir de timestamp Digiturno. */
export function bogotaFechaHoraPartsFromIso(iso: string | null | undefined): BogotaFechaHoraParts | null {
  if (!iso || !String(iso).trim()) return null;
  const d = parseDigiturnoTimestamp(String(iso));
  if (Number.isNaN(d.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BOGOTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const anio = Number.parseInt(pick("year"), 10);
  const mes = Number.parseInt(pick("month"), 10);
  const dia = Number.parseInt(pick("day"), 10);
  const hour = pick("hour");
  const minute = pick("minute");
  const second = pick("second");

  const dayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: BOGOTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);

  return {
    dayKey,
    fecha: `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${anio}`,
    anio,
    mes,
    dia,
    hora: `${hour}:${minute}:${second}`,
  };
}

/** Convierte hora 0–23 (o string `"18"`, `"18:00"`) a formato 12h (`6:00 PM`). */
export function formatHoraAmPm(horaRaw: number | string): string {
  let h: number;
  if (typeof horaRaw === "string") {
    const match = horaRaw.trim().match(/^(\d{1,2})/);
    h = match ? Number.parseInt(match[1], 10) : Number.NaN;
  } else {
    h = horaRaw;
  }
  if (!Number.isFinite(h) || h < 0 || h > 23) {
    return String(horaRaw);
  }
  const period = h < 12 ? "AM" : "PM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:00 ${period}`;
}
