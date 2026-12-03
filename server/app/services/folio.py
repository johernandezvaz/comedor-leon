"""Folio YYYYMMDD + consecutivo diario de 4 dígitos, compartido por empleados y visitantes."""

from datetime import date

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import BusinessError

_NEXT = text(
    """
    INSERT INTO folio_counters (service_date, last_seq) VALUES (:d, 1)
    ON CONFLICT (service_date) DO UPDATE SET last_seq = folio_counters.last_seq + 1
    RETURNING last_seq
    """
)


async def next_folio(db: AsyncSession, service_date: date) -> str:
    """Debe llamarse dentro de la transacción del registro: si esta se revierte, el número se libera.
    El UPSERT bloquea la fila del día hasta el commit, así que dos registros simultáneos no repiten."""
    seq = (await db.execute(_NEXT, {"d": service_date})).scalar_one()
    if seq > 9999:
        raise BusinessError("Se alcanzó el máximo de 9999 folios del día.")
    return f"{service_date:%Y%m%d}{seq:04d}"
