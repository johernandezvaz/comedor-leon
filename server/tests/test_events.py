import asyncio

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import text

from app.api.events import kiosk_event, web_event
from app.events import Event, publish

from .conftest import JEFE, Kiosk, add_employee, login


async def _next(queue: asyncio.Queue[Event], timeout: float = 3) -> Event:
    return await asyncio.wait_for(queue.get(), timeout)


async def test_registro_llega_por_listen_notify(app: FastAPI, kiosk: Kiosk) -> None:
    queue = await app.state.bus.subscribe()
    try:
        await add_employee(app, "1001")
        await kiosk.register("1001")
        ev = await _next(queue)
        assert ev["event"] == "record_created"
        assert ev["data"]["folio"] == "202609150001"
        assert ev["data"]["device_id"] == kiosk.device_id
    finally:
        app.state.bus.unsubscribe(queue)


async def test_evento_de_transaccion_revertida_no_sale(app: FastAPI) -> None:
    queue = await app.state.bus.subscribe()
    try:
        async with app.state.sessionmaker() as s:
            await publish(s, "record_created", {"id": -1})
            await s.rollback()
        async with app.state.sessionmaker() as s:
            await publish(s, "settings_changed", {"keys": ["x"]})
            await s.commit()
        # Solo llega el segundo: NOTIFY se entrega al hacer commit.
        assert (await _next(queue))["event"] == "settings_changed"
    finally:
        app.state.bus.unsubscribe(queue)


async def test_varios_suscriptores_reciben_el_mismo_evento(app: FastAPI) -> None:
    a, b = await app.state.bus.subscribe(), await app.state.bus.subscribe()
    try:
        async with app.state.sessionmaker() as s:
            await s.execute(text("SELECT 1"))
            await publish(s, "settings_changed", {"keys": ["company_title"]})
            await s.commit()
        assert (await _next(a))["event"] == (await _next(b))["event"] == "settings_changed"
    finally:
        app.state.bus.unsubscribe(a)
        app.state.bus.unsubscribe(b)


def test_filtro_de_eventos_por_tablet() -> None:
    job = {"event": "print_job_created", "data": {"id": 7, "device_id": 1}}
    assert kiosk_event(1, job) == ("print_job", {"id": 7})
    assert kiosk_event(2, job) is None
    assert kiosk_event(1, {"event": "device_revoked", "data": {"device_id": 1}}) == ("revoked", {})
    assert kiosk_event(2, {"event": "device_revoked", "data": {"device_id": 1}}) is None
    assert kiosk_event(1, {"event": "settings_changed", "data": {}}) == ("state_changed", {})
    assert kiosk_event(1, {"event": "record_created", "data": {}}) is None


def test_filtro_de_eventos_web() -> None:
    assert web_event({"event": "record_created", "data": {"id": 1}}) == ("record_created", {"id": 1})
    assert web_event({"event": "algo_interno", "data": {}}) is None


async def test_revocar_publica_evento(app: FastAPI, client: AsyncClient, kiosk: Kiosk) -> None:
    queue = await app.state.bus.subscribe()
    try:
        await login(client, JEFE["username"], JEFE["password"])
        await client.post(f"/api/devices/{kiosk.device_id}/revoke")
        ev = await _next(queue)
        assert kiosk_event(kiosk.device_id, ev) == ("revoked", {})
    finally:
        app.state.bus.unsubscribe(queue)
