"""SSE: /api/events (dashboard web) y /api/kiosk/events (tablet).

Qué evento ve cada cliente se decide en funciones puras (web_event / kiosk_event) para probarlas.
Los SSE no extienden la sesión web: cada 30 s sin eventos se revisa que siga viva.
"""

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse

from app.clock import Clock
from app.deps import DB, KioskDevice, Viewer
from app.events import Event, EventBus
from app.models import Device
from app.services import auth as auth_service
from app.services.print_jobs import pending_for_device

router = APIRouter(tags=["events"])

IDLE_CHECK_SECONDS = 30
PING_SECONDS = 15

WEB_EVENTS = {"record_created", "record_printed", "print_job_created", "print_job_updated",
              "device_revoked", "settings_changed"}


def web_event(ev: Event) -> tuple[str, dict[str, Any]] | None:
    name = ev.get("event")
    return (name, ev.get("data") or {}) if name in WEB_EVENTS else None


def kiosk_event(device_id: int, ev: Event) -> tuple[str, dict[str, Any]] | None:
    """Traduce un evento del bus a lo que le interesa a UNA tablet (None = no le corresponde)."""
    name, data = ev.get("event"), ev.get("data") or {}
    if name == "print_job_created" and data.get("device_id") == device_id:
        return "print_job", {"id": data["id"]}
    if name == "device_revoked" and data.get("device_id") == device_id:
        return "revoked", {}
    if name == "settings_changed":
        return "state_changed", {}
    return None


def _sse(name: str, data: dict[str, Any]) -> dict[str, str]:
    return {"event": name, "data": json.dumps(data, ensure_ascii=False, default=str)}


async def _stream(
    request: Request,
    bus: EventBus,
    initial: list[tuple[str, dict[str, Any]]],
    translate,  # type: ignore[no-untyped-def]
    still_valid,  # type: ignore[no-untyped-def]
    closing_events: set[str],
) -> AsyncIterator[dict[str, str]]:
    queue = await bus.subscribe()
    try:
        for name, data in initial:
            yield _sse(name, data)
        while True:
            if await request.is_disconnected():
                return
            try:
                ev = await asyncio.wait_for(queue.get(), timeout=IDLE_CHECK_SECONDS)
            except TimeoutError:
                if not await still_valid():
                    yield _sse("unauthorized", {})
                    return
                continue
            out = translate(ev)
            if out is not None:
                yield _sse(*out)
                if out[0] in closing_events:
                    return
    finally:
        bus.unsubscribe(queue)


@router.get("/api/events", response_class=EventSourceResponse)
async def web_events(request: Request, ctx: Viewer, db: DB) -> EventSourceResponse:
    # Lo que se use del admin se lee ANTES del rollback (que expira los objetos de la sesión).
    role = ctx.admin.role
    # Libera la conexión de BD de la dependencia: el stream puede durar horas.
    await db.rollback()
    maker = request.app.state.sessionmaker
    clock: Clock = request.app.state.clock
    token = ctx.token

    async def still_valid() -> bool:
        async with maker() as s:
            return await auth_service.is_session_alive(s, clock, token)

    gen = _stream(request, request.app.state.bus, [("hello", {"role": role})],
                  web_event, still_valid, set())
    return EventSourceResponse(gen, ping=PING_SECONDS)


@router.get("/api/kiosk/events", response_class=EventSourceResponse, tags=["kiosk"])
async def kiosk_events(request: Request, dev: KioskDevice, db: DB) -> EventSourceResponse:
    device_id = dev.id
    # Al (re)conectar se reenvían las reimpresiones que la tablet no confirmó.
    initial: list[tuple[str, dict[str, Any]]] = [("hello", {"device_id": device_id})]
    initial += [("print_job", {"id": job_id}) for job_id in await pending_for_device(db, device_id)]
    await db.rollback()
    maker = request.app.state.sessionmaker

    async def still_valid() -> bool:
        async with maker() as s:
            d = await s.get(Device, device_id)
            return d is not None and d.is_active

    gen = _stream(request, request.app.state.bus, initial,
                  lambda ev: kiosk_event(device_id, ev), still_valid, {"revoked"})
    return EventSourceResponse(gen, ping=PING_SECONDS)
