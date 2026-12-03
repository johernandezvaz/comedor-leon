"""Eventos en tiempo real con LISTEN/NOTIFY de PostgreSQL.

- `publish()` hace pg_notify dentro de la transacción: el evento sale solo si hay commit.
- `EventBus` (uno por proceso/worker) mantiene una conexión LISTEN y reparte cada evento a las
  colas de los clientes SSE conectados a ESE worker. Como todos los workers escuchan el mismo
  canal de PostgreSQL, un registro hecho en el worker A llega a un SSE abierto en el worker B.
"""

import asyncio
import contextlib
import json
import logging
from typing import Any

import psycopg
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

CHANNEL = "comedor_events"
QUEUE_SIZE = 200
log = logging.getLogger("comedor.events")

Event = dict[str, Any]


async def publish(db: AsyncSession, event: str, data: dict[str, Any]) -> None:
    payload = json.dumps({"event": event, "data": data}, default=str, ensure_ascii=False)
    await db.execute(text("SELECT pg_notify(:c, :p)"), {"c": CHANNEL, "p": payload})


def libpq_dsn(sqlalchemy_url: str) -> str:
    """postgresql+psycopg://… → postgresql://… (psycopg no entiende el dialecto de SQLAlchemy)."""
    return make_url(sqlalchemy_url).set(drivername="postgresql").render_as_string(hide_password=False)


class EventBus:
    def __init__(self, database_url: str) -> None:
        self._dsn = libpq_dsn(database_url)
        self._subscribers: set[asyncio.Queue[Event]] = set()
        self._task: asyncio.Task[None] | None = None
        self._ready = asyncio.Event()

    async def ensure_started(self) -> None:
        """Arranca el listener la primera vez que alguien se suscribe (y espera a que escuche)."""
        if self._task is None or self._task.done():
            self._ready = asyncio.Event()
            self._task = asyncio.create_task(self._run(), name="comedor-event-bus")
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(self._ready.wait(), timeout=5)

    async def _run(self) -> None:
        backoff = 1.0
        while True:
            try:
                async with await psycopg.AsyncConnection.connect(self._dsn, autocommit=True) as conn:
                    await conn.execute(f"LISTEN {CHANNEL}")
                    self._ready.set()
                    backoff = 1.0
                    async for notify in conn.notifies():
                        self._dispatch(notify.payload)
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 — reconectar siempre
                self._ready.clear()
                log.exception("Listener de eventos caído; reintento en %.0f s", backoff)
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, 30)

    def _dispatch(self, payload: str) -> None:
        try:
            event: Event = json.loads(payload)
        except ValueError:
            return
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                # Cliente lento: se descarta el evento para él (el siguiente heartbeat/consulta lo corrige).
                log.warning("Cola SSE llena; evento descartado")

    async def subscribe(self) -> asyncio.Queue[Event]:
        await self.ensure_started()
        queue: asyncio.Queue[Event] = asyncio.Queue(maxsize=QUEUE_SIZE)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[Event]) -> None:
        self._subscribers.discard(queue)

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._task
            self._task = None
