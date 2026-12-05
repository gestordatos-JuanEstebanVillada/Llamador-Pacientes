from sqlalchemy import bindparam, text
from sqlalchemy.orm import Session


def fetch_idemed_by_usernames(db: Session, usernames: list[str]) -> dict[str, str]:
    """Mapa UPPER(TRIM(IDECOD)) -> IDEMED desde SIIDE (solo lectura)."""
    keys = {u.strip().upper() for u in usernames if u and str(u).strip()}
    if not keys:
        return {}
    stmt = text(
        """
        SELECT UPPER(TRIM(IDECOD)) AS idecod_key, TRIM(IDEMED) AS idemed
        FROM siide
        WHERE UPPER(TRIM(IDECOD)) IN :names
        """
    ).bindparams(bindparam("names", expanding=True))
    rows = db.execute(stmt, {"names": list(keys)}).mappings()
    out: dict[str, str] = {}
    for row in rows:
        key = row.get("idecod_key")
        idemed = row.get("idemed")
        if key is None or idemed is None:
            continue
        k = str(key).strip()
        v = str(idemed).strip()
        if k and v and k not in out:
            out[k] = v
    return out