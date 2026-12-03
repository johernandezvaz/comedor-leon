import shutil
from pathlib import Path

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.models import AuditLog, Setting

from .conftest import JEFE, VIEWER, Kiosk, add_employee, login

NEW = {"username": "maria", "full_name": "María Pérez", "role": "ADMIN", "password": "temporal123", "pin": "5555"}


async def _jefe(client: AsyncClient) -> list[dict]:
    assert (await login(client, JEFE["username"], JEFE["password"])).status_code == 200
    return (await client.get("/api/admins")).json()


def _by(admins: list[dict], username: str) -> dict:
    return next(a for a in admins if a["username"] == username)


async def test_alta_de_administrador_pide_cambio_al_entrar(client: AsyncClient) -> None:
    admins = await _jefe(client)
    assert {"jefe", "consulta", "admin"} == {a["username"] for a in admins}  # admin = alta inicial del seed
    assert _by(admins, "jefe")["has_pin"] is True and _by(admins, "consulta")["has_pin"] is False

    r = await client.post("/api/admins", json=NEW)
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["role"], body["must_change_credentials"], body["has_pin"]) == ("ADMIN", True, True)
    assert "password" not in body and "pin_hash" not in body

    dup = await client.post("/api/admins", json={**NEW, "username": "MARIA"})
    assert dup.status_code == 422 and dup.json()["field"] == "username"
    same_pin = await client.post("/api/admins", json={**NEW, "username": "otro", "pin": JEFE["pin"]})
    assert same_pin.status_code == 422 and same_pin.json()["field"] == "pin"
    no_pin = await client.post("/api/admins", json={**NEW, "username": "otro", "pin": None})
    assert no_pin.status_code == 422 and no_pin.json()["field"] == "pin"
    # Un VIEWER no lleva PIN aunque se envíe.
    viewer = await client.post("/api/admins", json={**NEW, "username": "rh2", "role": "VIEWER", "pin": "7777"})
    assert viewer.status_code == 201 and viewer.json()["has_pin"] is False

    await client.post("/api/auth/logout")
    await login(client, "maria", "temporal123")
    me = (await client.get("/api/auth/me")).json()
    assert me["must_change_credentials"] is True
    assert (await client.get("/api/admins")).status_code == 403  # hasta cambiar credenciales


async def test_edicion_y_cambio_de_rol(client: AsyncClient) -> None:
    admins = await _jefe(client)
    jefe, consulta = _by(admins, "jefe"), _by(admins, "consulta")

    # Uno mismo no se cambia el rol.
    r = await client.put(f"/api/admins/{jefe['id']}", json={"full_name": "Jefe", "role": "VIEWER"})
    assert r.status_code == 409 and r.json()["field"] == "role"

    # VIEWER → ADMIN exige PIN.
    r = await client.put(f"/api/admins/{consulta['id']}", json={"full_name": "Consulta RH", "role": "ADMIN"})
    assert r.status_code == 422 and r.json()["field"] == "pin"
    r = await client.put(f"/api/admins/{consulta['id']}",
                         json={"full_name": " Consulta   RH ", "role": "ADMIN", "pin": "8888"})
    assert r.status_code == 200 and (r.json()["role"], r.json()["has_pin"], r.json()["full_name"]) == (
        "ADMIN", True, "Consulta RH")

    # ADMIN → VIEWER borra el PIN (ya no autoriza visitantes).
    r = await client.put(f"/api/admins/{consulta['id']}", json={"full_name": "Consulta RH", "role": "VIEWER"})
    assert r.status_code == 200 and r.json()["has_pin"] is False
    assert (await client.put("/api/admins/99999", json={"full_name": "X", "role": "VIEWER"})).status_code == 404


async def test_no_se_desactiva_uno_mismo_ni_el_ultimo_admin(client: AsyncClient, app: FastAPI) -> None:
    admins = await _jefe(client)
    jefe = _by(admins, "jefe")
    r = await client.post(f"/api/admins/{jefe['id']}/deactivate")
    assert r.status_code == 409 and "sí mismo" in r.json()["detail"]

    maria = (await client.post("/api/admins", json=NEW)).json()
    r = await client.post(f"/api/admins/{maria['id']}/deactivate")
    assert r.status_code == 200 and r.json()["is_active"] is False
    r = await client.post(f"/api/admins/{maria['id']}/activate")
    assert r.json()["is_active"] is True



async def test_desactivar_cierra_sus_sesiones(app: FastAPI, client: AsyncClient) -> None:
    import httpx

    from .conftest import XRW

    admins = await _jefe(client)
    consulta = _by(admins, "consulta")
    other = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", headers=XRW)
    async with other:
        await login(other, VIEWER["username"], VIEWER["password"])
        assert (await other.get("/api/auth/me")).status_code == 200
        await client.post(f"/api/admins/{consulta['id']}/deactivate")
        assert (await other.get("/api/auth/me")).status_code == 401
        assert (await login(other, VIEWER["username"], VIEWER["password"])).status_code == 401


async def test_restablecer_contrasena_y_pin(app: FastAPI, client: AsyncClient, db: AsyncSession) -> None:
    import httpx

    from .conftest import XRW

    admins = await _jefe(client)
    jefe, consulta = _by(admins, "jefe"), _by(admins, "consulta")
    other = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", headers=XRW)
    async with other:
        await login(other, VIEWER["username"], VIEWER["password"])
        r = await client.post(f"/api/admins/{consulta['id']}/reset-password", json={"password": "nueva12345"})
        assert r.status_code == 200 and r.json()["must_change_credentials"] is True
        assert (await other.get("/api/auth/me")).status_code == 401  # sesión cerrada
        assert (await login(other, VIEWER["username"], VIEWER["password"])).status_code == 401
        assert (await login(other, VIEWER["username"], "nueva12345")).status_code == 200

    short = await client.post(f"/api/admins/{consulta['id']}/reset-password", json={"password": "corta"})
    assert short.status_code == 422
    mine = await client.post(f"/api/admins/{jefe['id']}/reset-password", json={"password": "otra123456"})
    assert mine.status_code == 409

    # PIN: solo ADMIN, sin repetir el de otro.
    assert (await client.post(f"/api/admins/{consulta['id']}/reset-pin", json={"pin": "1111"})).status_code == 422
    maria = (await client.post("/api/admins", json=NEW)).json()
    taken = await client.post(f"/api/admins/{maria['id']}/reset-pin", json={"pin": JEFE["pin"]})
    assert taken.status_code == 422
    assert (await client.post(f"/api/admins/{maria['id']}/reset-pin", json={"pin": "246810"})).status_code == 200

    actions = set(await db.scalars(select(AuditLog.action).where(AuditLog.entity == "admin")))
    assert {"create", "reset_password", "reset_pin"} <= actions
    details = [d for d in await db.scalars(select(AuditLog.details)) if d]
    assert not any("nueva12345" in str(d) or "246810" in str(d) for d in details)  # sin secretos


async def test_viewer_no_administra(client: AsyncClient) -> None:
    await login(client, VIEWER["username"], VIEWER["password"])
    for method, path in [("get", "/api/admins"), ("get", "/api/settings"), ("get", "/api/backup"),
                         ("get", "/api/devices")]:
        assert (await client.request(method, path)).status_code == 403, path
    assert (await client.post("/api/admins", json=NEW)).status_code == 403


# --- ajustes -------------------------------------------------------------------------


async def test_ajustes_generales(client: AsyncClient, app: FastAPI, db: AsyncSession) -> None:
    await add_employee(app, "500")
    await _jefe(client)
    cur = (await client.get("/api/settings")).json()
    assert cur["visitor_number"] == "9999" and [s["code"] for s in cur["shifts"]] == ["DESAYUNO", "COMIDA", "CENA"]

    body = {"visitor_number": "0777", "company_title": "  PLANTA LEÓN ", "ticket_footer": "Gracias"}
    r = await client.put("/api/settings", json=body)
    assert r.status_code == 200, r.text
    assert (r.json()["visitor_number"], r.json()["company_title"]) == ("777", "PLANTA LEÓN")

    clash = await client.put("/api/settings", json={**body, "visitor_number": "500"})
    assert clash.status_code == 422 and clash.json()["field"] == "visitor_number"
    blank = await client.put("/api/settings", json={**body, "ticket_footer": "   "})
    assert blank.status_code == 422 and blank.json()["field"] == "ticket_footer"

    log = (await db.scalars(select(AuditLog).where(AuditLog.entity == "settings"))).one()
    assert log.details["company_title"] == {"before": "COMEDOR DEMO", "after": "PLANTA LEÓN"}
    assert (await db.get(Setting, "visitor_number")).value == "777"  # type: ignore[union-attr]


async def test_turnos(client: AsyncClient, kiosk: Kiosk, clock: FixedClock) -> None:
    await _jefe(client)
    shifts = [
        {"code": "DESAYUNO", "start_time": "06:00", "end_time": "10:00", "enabled": True},
        {"code": "COMIDA", "start_time": "12:30", "end_time": "15:30", "enabled": True},
        {"code": "CENA", "start_time": "19:00", "end_time": "22:30", "enabled": False},
    ]
    r = await client.put("/api/settings/shifts", json={"shifts": shifts})
    assert r.status_code == 200, r.text
    got = {s["code"]: s for s in r.json()["shifts"]}
    assert got["COMIDA"]["start_time"] == "12:30:00" and got["CENA"]["enabled"] is False
    assert got["COMIDA"]["label"] == "Comida"

    # La tablet ve el cambio en su estado.
    state = (await client.get("/api/kiosk/state", headers=kiosk.headers)).json()
    assert state["active_shift"]["code"] == "DESAYUNO"
    clock.set(clock.now().replace(hour=10, minute=30))
    state = (await client.get("/api/kiosk/state", headers=kiosk.headers)).json()
    assert state["active_shift"] is None and state["next_shift"]["code"] == "COMIDA"
    await _jefe(client)  # 2 h después la sesión web ya expiró

    overlap = [{**shifts[0], "end_time": "13:00"}, *shifts[1:]]
    r = await client.put("/api/settings/shifts", json={"shifts": overlap})
    assert r.status_code == 422 and "traslapan" in r.json()["detail"]
    backwards = [{**shifts[0], "start_time": "11:00"}, *shifts[1:]]
    assert (await client.put("/api/settings/shifts", json={"shifts": backwards})).status_code == 422
    none = [{**s, "enabled": False} for s in shifts]
    r = await client.put("/api/settings/shifts", json={"shifts": none})
    assert r.status_code == 422 and "al menos un turno" in r.json()["detail"]
    dup = [shifts[0], shifts[0], shifts[2]]
    assert (await client.put("/api/settings/shifts", json={"shifts": dup})).status_code == 422


# --- dispositivos ----------------------------------------------------------------------


async def test_dispositivos_con_estado_en_linea(client: AsyncClient, kiosk: Kiosk, clock: FixedClock) -> None:
    await client.post("/api/kiosk/heartbeat", json={"printer_status": "READY"}, headers=kiosk.headers)
    await _jefe(client)
    dev = (await client.get("/api/devices")).json()[0]
    assert dev["online"] is True
    r = await client.post("/api/devices", json={"name": "Tablet 2"})
    assert r.status_code == 201 and r.json()["token"].startswith("cmd_")
    devs = {d["name"]: d for d in (await client.get("/api/devices")).json()}
    assert devs["Tablet 2"]["online"] is False

    await client.post(f"/api/devices/{dev['id']}/revoke")
    assert (await client.get("/api/kiosk/state", headers=kiosk.headers)).status_code == 401
    devs = {d["name"]: d for d in (await client.get("/api/devices")).json()}
    assert devs["Tablet 1"]["online"] is False and devs["Tablet 1"]["is_active"] is False


# --- respaldo ----------------------------------------------------------------------------


async def test_respaldo_sin_pg_dump(client: AsyncClient, app: FastAPI, tmp_path: Path) -> None:
    app.state.settings = app.state.settings.model_copy(update={"pg_dump_path": str(tmp_path / "no-existe.exe")})
    await _jefe(client)
    check = (await client.get("/api/backup/check")).json()
    assert check["ok"] is False and "PG_DUMP_PATH" in check["message"]
    r = await client.get("/api/backup")
    assert r.status_code == 500 and "PG_DUMP_PATH" in r.json()["detail"]


def _pg_dump(app: FastAPI) -> str | None:
    path = app.state.settings.pg_dump_path
    return path if Path(path).is_file() else shutil.which(path)


async def test_respaldo_con_pg_dump(client: AsyncClient, app: FastAPI, db: AsyncSession) -> None:
    if _pg_dump(app) is None:
        pytest.skip("pg_dump no está instalado en esta máquina")
    await _jefe(client)
    check = (await client.get("/api/backup/check")).json()
    assert check["ok"] is True and "pg_dump" in check["version"]

    r = await client.get("/api/backup")
    assert r.status_code == 200, r.text
    assert r.content[:5] == b"PGDMP"  # formato custom de pg_dump
    assert 'filename="comedor_respaldo_2026-09-15_0815.dump"' in r.headers["content-disposition"]
    log = (await db.scalars(select(AuditLog).where(AuditLog.action == "backup"))).one()
    assert log.details["bytes"] == len(r.content)
