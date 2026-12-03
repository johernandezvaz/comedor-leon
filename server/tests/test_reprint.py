import asyncio

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import MealRecord

from .conftest import JEFE, VIEWER, Kiosk, add_employee, login, new_kiosk


async def _registered(app: FastAPI, kiosk: Kiosk) -> int:
    await add_employee(app, "1001", "Juan Pérez")
    r = await kiosk.register("1001")
    await kiosk.client.post(f"/api/kiosk/records/{r['ticket']['record_id']}/print-failed",
                            json={"error": "Sin papel"}, headers=kiosk.headers)
    return int(r["ticket"]["record_id"])


async def test_flujo_completo_de_reimpresion(app: FastAPI, client: AsyncClient, kiosk: Kiosk, db: AsyncSession) -> None:
    rid = await _registered(app, kiosk)
    queue = await app.state.bus.subscribe()
    try:
        await login(client, JEFE["username"], JEFE["password"])
        r = await client.post(f"/api/records/{rid}/reprint", json={})
        assert r.status_code == 201, r.text
        job = r.json()
        assert (job["status"], job["device_id"]) == ("PENDING", kiosk.device_id)
        ev = await asyncio.wait_for(queue.get(), 3)
        assert ev["event"] == "print_job_created" and ev["data"]["id"] == job["id"]
    finally:
        app.state.bus.unsubscribe(queue)

    # La tablet pide el ticket → SENT
    t = await client.get(f"/api/kiosk/print-jobs/{job['id']}", headers=kiosk.headers)
    assert t.status_code == 200
    assert t.json()["reprint"] is True
    assert (t.json()["folio"], t.json()["shift_label"]) == ("202609150001", "Desayuno")
    assert (await client.get(f"/api/print-jobs/{job['id']}")).json()["status"] == "SENT"

    # Imprime y confirma → PRINTED y el registro queda impreso
    ok = await client.post(f"/api/kiosk/print-jobs/{job['id']}/result", json={"ok": True}, headers=kiosk.headers)
    assert ok.status_code == 200
    assert (await client.get(f"/api/print-jobs/{job['id']}")).json()["status"] == "PRINTED"
    rec = await db.scalar(select(MealRecord).where(MealRecord.id == rid))
    assert rec is not None and rec.printed is True and rec.print_error is None


async def test_reimpresion_fallida(app: FastAPI, client: AsyncClient, kiosk: Kiosk) -> None:
    rid = await _registered(app, kiosk)
    await login(client, JEFE["username"], JEFE["password"])
    job = (await client.post(f"/api/records/{rid}/reprint", json={})).json()
    await client.post(f"/api/kiosk/print-jobs/{job['id']}/result", json={"ok": False, "error": "Tapa abierta"},
                      headers=kiosk.headers)
    got = (await client.get(f"/api/print-jobs/{job['id']}")).json()
    assert (got["status"], got["error"]) == ("ERROR", "Tapa abierta")


async def test_solo_la_tablet_destino_ve_el_trabajo(app: FastAPI, client: AsyncClient, kiosk: Kiosk) -> None:
    rid = await _registered(app, kiosk)
    other = await new_kiosk(app, client, "Tablet 2")
    await login(client, JEFE["username"], JEFE["password"])
    job = (await client.post(f"/api/records/{rid}/reprint", json={})).json()
    assert (await client.get(f"/api/kiosk/print-jobs/{job['id']}", headers=other.headers)).status_code == 404
    # También se puede mandar a otra tablet explícitamente.
    job2 = (await client.post(f"/api/records/{rid}/reprint", json={"device_id": other.device_id})).json()
    assert job2["device_id"] == other.device_id


async def test_si_la_tablet_original_fue_revocada_usa_otra_activa(app: FastAPI, client: AsyncClient, kiosk: Kiosk) -> None:
    rid = await _registered(app, kiosk)
    other = await new_kiosk(app, client, "Tablet 2")
    await login(client, JEFE["username"], JEFE["password"])
    await client.post(f"/api/devices/{kiosk.device_id}/revoke")
    job = (await client.post(f"/api/records/{rid}/reprint", json={})).json()
    assert job["device_id"] == other.device_id
    await client.post(f"/api/devices/{other.device_id}/revoke")
    r = await client.post(f"/api/records/{rid}/reprint", json={})
    assert r.status_code == 409


async def test_viewer_no_reimprime(app: FastAPI, client: AsyncClient, kiosk: Kiosk) -> None:
    rid = await _registered(app, kiosk)
    await login(client, VIEWER["username"], VIEWER["password"])
    assert (await client.post(f"/api/records/{rid}/reprint", json={})).status_code == 403
