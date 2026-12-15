import logging

from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

_SIIDE_BATCH = 200


def fetch_idemed_by_usernames(db: Session, usernames: list[str]) -> dict[str, str]:
    """Mapa UPPER(TRIM(IDECOD)) -> IDEMED desde SIIDE (solo lectura)."""
    keys = sorted({u.strip().upper() for u in usernames if u and str(u).strip()})
    if not keys:
        return {}
    out: dict[str, str] = {}
    try:
        for offset in range(0, len(keys), _SIIDE_BATCH):
            chunk = keys[offset : offset + _SIIDE_BATCH]
            stmt = text(
                """
                SELECT UPPER(TRIM(IDECOD)) AS idecod_key, TRIM(IDEMED) AS idemed
                FROM siide
                WHERE UPPER(TRIM(IDECOD)) IN :names
                """
            ).bindparams(bindparam("names", expanding=True))
            rows = db.execute(stmt, {"names": chunk}).mappings()
            for row in rows:
                key = row.get("idecod_key")
                idemed = row.get("idemed")
                if key is None or idemed is None:
                    continue
                k = str(key).strip()
                v = str(idemed).strip()
                if k and v and k not in out:
                    out[k] = v
    except Exception:
        logger.warning("fetch_idemed_by_usernames", exc_info=True)
        return out
    return out