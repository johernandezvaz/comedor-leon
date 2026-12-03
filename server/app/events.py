"""Publicación de eventos con NOTIFY de PostgreSQL.

pg_notify dentro de la transacción se entrega solo al hacer commit, así un evento nunca
anuncia algo que se revirtió. El listener (LISTEN) que reparte a los SSE llega en el paso 3.
"""

import json
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

CHANNEL = "comedor_events"


async def publish(db: AsyncSession, event: str, data: dict[str, Any]) -> None:
    payload = json.dumps({"event": event, "data": data}, default=str, ensure_ascii=False)
    await db.execute(text("SELECT pg_notify(:c, :p)"), {"c": CHANNEL, "p": payload})
