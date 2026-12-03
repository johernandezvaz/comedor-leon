from httpx import AsyncClient

from .conftest import JEFE, VIEWER, Kiosk, login


async def test_kiosko_sin_token(client: AsyncClient) -> None:
    assert (await client.get("/api/kiosk/state")).status_code == 401
    bad = {"Authorization": "Bearer cmd_inventado"}
    assert (await client.get("/api/kiosk/state", headers=bad)).status_code == 401


async def test_alta_desde_web_y_uso_del_token(client: AsyncClient) -> None:
    await login(client, JEFE["username"], JEFE["password"])
    created = (await client.post("/api/devices", json={"name": "Tablet Comedor"})).json()
    token = created["token"]
    assert token.startswith("cmd_")
    await client.post("/api/auth/logout")

    st = await client.get("/api/kiosk/state", headers={"Authorization": f"Bearer {token}"})
    assert st.status_code == 200
    body = st.json()
    assert body["device_name"] == "Tablet Comedor"
    assert body["active_shift"]["code"] == "DESAYUNO"
    assert body["next_shift"]["code"] == "COMIDA"
    assert body["company_title"] == "COMEDOR DEMO"
    assert body["server_time"].startswith("2026-09-15T08:15:00-06:00")
    assert [s["code"] for s in body["shifts"]] == ["DESAYUNO", "COMIDA", "CENA"]


async def test_revocacion(client: AsyncClient, kiosk: Kiosk) -> None:
    assert (await client.get("/api/kiosk/state", headers=kiosk.headers)).status_code == 200
    await login(client, JEFE["username"], JEFE["password"])
    r = await client.post(f"/api/devices/{kiosk.device_id}/revoke")
    assert r.status_code == 200 and r.json()["is_active"] is False
    assert (await client.get("/api/kiosk/state", headers=kiosk.headers)).status_code == 401
    assert (await client.post("/api/kiosk/register", json={"employee_number": "1"}, headers=kiosk.headers)).status_code == 401


async def test_token_de_dispositivo_no_abre_la_web(client: AsyncClient, kiosk: Kiosk) -> None:
    assert (await client.get("/api/dashboard/summary", headers=kiosk.headers)).status_code == 401
    assert (await client.get("/api/devices", headers=kiosk.headers)).status_code == 401


async def test_heartbeat_reporta_impresora(client: AsyncClient, kiosk: Kiosk) -> None:
    r = await client.post("/api/kiosk/heartbeat", headers=kiosk.headers,
                          json={"printer_status": "ERROR", "printer_detail": "Sin papel", "app_version": "0.1.0"})
    assert r.status_code == 200
    await login(client, JEFE["username"], JEFE["password"])
    dev = next(d for d in (await client.get("/api/devices")).json() if d["id"] == kiosk.device_id)
    assert (dev["printer_status"], dev["printer_detail"], dev["app_version"]) == ("ERROR", "Sin papel", "0.1.0")
    assert dev["last_seen_at"] is not None


async def test_verificar_admin_para_configurar_tablet(client: AsyncClient) -> None:
    url = "/api/kiosk/setup/verify-admin"
    assert (await client.post(url, json={"username": "jefe", "password": JEFE["password"]})).status_code == 200
    # Un VIEWER no puede configurar tablets.
    assert (await client.post(url, json={"username": VIEWER["username"], "password": VIEWER["password"]})).status_code == 401
    assert (await client.post(url, json={"username": "jefe", "password": "mal"})).status_code == 401
    for _ in range(2):
        await client.post(url, json={"username": "jefe", "password": "mal"})
    assert (await client.post(url, json={"username": "jefe", "password": JEFE["password"]})).status_code == 429
