"""Utilidades de zona horaria — operación en America/Bogota."""

from datetime import date, datetime, time, timedelta, timezone

try:
    from zoneinfo import ZoneInfo

    BOGOTA_TZ = ZoneInfo("America/Bogota")
    UTC = ZoneInfo("UTC")
except Exception:  # pragma: no cover — Windows sin tzdata
    BOGOTA_TZ = timezone(timedelta(hours=-5))
    UTC = timezone.utc

# Llamadas médicas / dashboard: TIMESTAMP naive en UTC. Digiturno: naive en hora Colombia.
DB_STORES_UTC_NAIVE = True


def now_bogota() -> datetime:
    return datetime.now(BOGOTA_TZ)


def now_bogota_naive() -> datetime:
    """Hora actual Colombia (UTC-5) sin tzinfo — para columnas TIMESTAMP naive de Digiturno."""
    return datetime.now(BOGOTA_TZ).replace(tzinfo=None)


def naive_bogota_to_aware(dt: datetime) -> datetime:
    """Naive almacenado como hora Colombia → aware para JSON con offset -05:00."""
    if dt.tzinfo is not None:
        return dt.astimezone(BOGOTA_TZ)
    return dt.replace(tzinfo=BOGOTA_TZ)


def today_bogota() -> date:
    return now_bogota().date()


def parse_fecha_param(fecha: str | None) -> date:
    if not fecha:
        return today_bogota()
    return date.fromisoformat(fecha)


def parse_date_range(start_date: str | None, end_date: str | None) -> tuple[date, date]:
    today = today_bogota()
    end = parse_fecha_param(end_date) if end_date else today
    start = parse_fecha_param(start_date) if start_date else end
    if start > end:
        start, end = end, start
    return start, end


def days_inclusive(start: date, end: date) -> int:
    return (end - start).days + 1


def range_bounds_utc_naive(start: date, end: date) -> tuple[datetime, datetime]:
    """Rango [start, end] inclusive en Bogotá → [start_utc, end_utc_exclusive)."""
    start_utc, _ = day_bounds_utc_naive(start)
    _, end_utc = day_bounds_utc_naive(end)
    return start_utc, end_utc


def day_bounds_utc_naive(day: date) -> tuple[datetime, datetime]:
    """Inicio (inclusive) y fin (exclusive) del día en Bogotá, como naive UTC para la BD."""
    start_bogota = datetime.combine(day, time.min, tzinfo=BOGOTA_TZ)
    end_bogota = start_bogota + timedelta(days=1)
    if DB_STORES_UTC_NAIVE:
        start = start_bogota.astimezone(UTC).replace(tzinfo=None)
        end = end_bogota.astimezone(UTC).replace(tzinfo=None)
        return start, end
    start = start_bogota.replace(tzinfo=None)
    end = end_bogota.replace(tzinfo=None)
    return start, end


def week_start_utc_naive(day: date) -> datetime:
    """Lunes de la semana del día dado (Bogotá), inicio en naive UTC."""
    weekday = day.weekday()
    monday = day - timedelta(days=weekday)
    start, _ = day_bounds_utc_naive(monday)
    return start


def utc_naive_to_bogota(dt: datetime) -> datetime:
    if DB_STORES_UTC_NAIVE:
        return dt.replace(tzinfo=UTC).astimezone(BOGOTA_TZ)
    return dt.replace(tzinfo=BOGOTA_TZ)


def bogota_hour_from_utc_naive(dt: datetime) -> int:
    return utc_naive_to_bogota(dt).hour


def day_bounds_bogota_naive_inclusive(start: date, end: date) -> tuple[datetime, datetime]:
    """Rango inclusive en hora Colombia naive (Digiturno / auditoría)."""
    start_dt = datetime.combine(start, time.min)
    end_dt = datetime.combine(end, time(23, 59, 59))
    return start_dt, end_dt


def ensure_bogota_naive(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(BOGOTA_TZ).replace(tzinfo=None)
    return dt


def sec_between_nonneg(end: datetime | None, start: datetime | None) -> int | None:
    end_n = ensure_bogota_naive(end)
    start_n = ensure_bogota_naive(start)
    if end_n is None or start_n is None:
        return None
    delta = (end_n - start_n).total_seconds()
    if delta < 0:
        return None
    return int(delta)


def format_hms_bogota_naive(dt: datetime | None) -> str | None:
    n = ensure_bogota_naive(dt)
    if n is None:
        return None
    return n.strftime("%H:%M:%S")


def format_duration_min_sec(total_sec: int | None) -> str | None:
    if total_sec is None or total_sec < 0:
        return None
    s = int(total_sec)
    if s < 60:
        return f"{s} seg"
    m, rem = divmod(s, 60)
    if rem == 0:
        return f"{m} min"
    return f"{m} min {rem} seg"


def format_duration_hours_min(total_sec: int | None) -> str | None:
    if total_sec is None or total_sec < 0:
        return None
    s = int(total_sec)
    if s < 60:
        return f"{s} seg"
    total_min = s // 60
    h, rem = divmod(total_min, 60)
    if h == 0:
        return f"{total_min} min"
    if rem == 0:
        return f"{h}h"
    return f"{h}h {rem}m"


def format_time_ampm_bogota_from_llamada_db(dt: datetime) -> str:
    """Hora 12h Colombia para `LLAMADOR_LLAMADAS.fecha_llamada` (naive UTC en BD)."""
    local = utc_naive_to_bogota(dt)
    return local.strftime("%I:%M %p").lstrip("0").replace(" 0", " ")
