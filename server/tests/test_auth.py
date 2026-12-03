from datetime import timedelta

from httpx import AsyncClient

from app.clock import FixedClock

from .conftest import JEFE, VIEWER, login


async def test_login_crea_cookie_segura(client: AsyncClient) -> None:
    r = await login(client, JEFE["username"], JEFE["password"])
    assert r.status_code == 200
    assert r.json()["role"] == "ADMIN"
    cookie = r.headers["set-cookie"].lower()
    assert "comedor_session=" in cookie
    assert "httponly" in cookie and "samesite=strict" in cookie
    assert (await client.get("/api/auth/me")).json()["username"] == "jefe"


async def test_usuario_sin_distinguir_mayusculas(client: AsyncClient) -> None:
    assert (await login(client, "JEFE", JEFE["password"])).status_code == 200


async def test_credenciales_incorrectas(client: AsyncClient) -> None:
    r = await login(client, JEFE["username"], "otra-cosa")
    assert r.status_code == 401
    assert (await login(client, "noexiste", "loquesea")).status_code == 401


async def test_rate_limit_5_por_minuto(client: AsyncClient, clock: FixedClock) -> None:
    for _ in range(5):
        assert (await login(client, "jefe", "mala-clave")).status_code == 401
    assert (await login(client, JEFE["username"], JEFE["password"])).status_code == 429
    clock.set(clock.now() + timedelta(seconds=61))
    assert (await login(client, JEFE["username"], JEFE["password"])).status_code == 200


async def test_cambio_obligatorio_en_primer_login(client: AsyncClient) -> None:
    r = await login(client, "admin", "admin123")
    assert r.status_code == 200
    assert r.json()["must_change_credentials"] is True
    blocked = await client.get("/api/dashboard/summary")
    assert blocked.status_code == 403
    assert blocked.json()["detail"] == "MUST_CHANGE_CREDENTIALS"

    # El PIN nuevo no puede ser el de otro administrador.
    dup = await client.post("/api/auth/change-credentials",
                            json={"current_password": "admin123", "new_password": "nueva-clave-1", "new_pin": "4321"})
    assert dup.status_code == 422

    ok = await client.post("/api/auth/change-credentials",
                           json={"current_password": "admin123", "new_password": "nueva-clave-1", "new_pin": "5678"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["must_change_credentials"] is False
    assert (await client.get("/api/dashboard/summary")).status_code == 200


async def test_sesion_expira_tras_15_min_sin_actividad(client: AsyncClient, clock: FixedClock) -> None:
    await login(client, JEFE["username"], JEFE["password"])
    start = clock.now()
    # Con actividad cada 10 min la sesión sigue viva.
    for minutes in (10, 20, 30):
        clock.set(start + timedelta(minutes=minutes))
        assert (await client.get("/api/auth/me")).status_code == 200
    clock.set(start + timedelta(minutes=45, seconds=1))
    assert (await client.get("/api/auth/me")).status_code == 401
    # Una vez expirada, no revive.
    clock.set(start + timedelta(minutes=31))
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_logout(client: AsyncClient) -> None:
    await login(client, JEFE["username"], JEFE["password"])
    assert (await client.post("/api/auth/logout")).status_code == 200
    assert (await client.get("/api/auth/me")).status_code == 401


async def test_sin_sesion(client: AsyncClient) -> None:
    assert (await client.get("/api/dashboard/summary")).status_code == 401


async def test_roles_viewer_solo_lectura(client: AsyncClient) -> None:
    assert (await login(client, VIEWER["username"], VIEWER["password"])).status_code == 200
    assert (await client.get("/api/dashboard/summary")).status_code == 200
    q = {"date_from": "2026-09-01", "date_to": "2026-09-30"}
    assert (await client.get("/api/reports/by-date", params=q)).status_code == 200
    assert (await client.get("/api/reports/by-employee", params=q)).status_code == 200
    assert (await client.post("/api/devices", json={"name": "Tablet X"})).status_code == 403
    assert (await client.get("/api/devices")).status_code == 403


async def test_roles_admin_puede_escribir(client: AsyncClient) -> None:
    await login(client, JEFE["username"], JEFE["password"])
    assert (await client.post("/api/devices", json={"name": "Tablet X"})).status_code == 201


async def test_mutacion_exige_x_requested_with(client: AsyncClient) -> None:
    r = await client.post("/api/auth/login", json={"username": "jefe", "password": "x"},
                          headers={"X-Requested-With": ""})
    assert r.status_code == 403
