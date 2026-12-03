from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pytest
from fastapi import FastAPI

from app.clock import FixedClock
from app.config import Settings
from app.main import create_app

TZ = ZoneInfo("America/Mexico_City")


def make_client(static_dir: Path, clock: FixedClock | None = None) -> httpx.AsyncClient:
    app = create_app(Settings(env="test", static_dir=static_dir), clock=clock)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><div id=root></div>", encoding="utf-8")
    (tmp_path / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    return tmp_path


async def test_health_usa_reloj_inyectado(static_dir: Path) -> None:
    clock = FixedClock(TZ, datetime(2026, 9, 15, 8, 15))
    async with make_client(static_dir, clock) as c:
        r = await c.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["time_zone"] == "America/Mexico_City"
    assert body["server_time"].startswith("2026-09-15T08:15:00-06:00")


async def test_spa_fallback_a_index(static_dir: Path) -> None:
    async with make_client(static_dir) as c:
        r = await c.get("/empleados/123")
    assert r.status_code == 200
    assert "id=root" in r.text


async def test_spa_sirve_assets(static_dir: Path) -> None:
    async with make_client(static_dir) as c:
        r = await c.get("/assets/app.js")
    assert r.status_code == 200
    assert "immutable" in r.headers["cache-control"]


async def test_api_inexistente_no_cae_al_spa(static_dir: Path) -> None:
    async with make_client(static_dir) as c:
        r = await c.get("/api/no-existe")
    assert r.status_code == 404


async def test_no_sale_de_static_dir(static_dir: Path) -> None:
    async with make_client(static_dir) as c:
        r = await c.get("/..%2f..%2fpyproject.toml")
    assert r.status_code == 200
    assert "id=root" in r.text  # cae a index.html, no al archivo


async def test_cabeceras_de_seguridad(static_dir: Path) -> None:
    async with make_client(static_dir) as c:
        r = await c.get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "default-src 'self'" in r.headers["content-security-policy"]
    assert r.headers["cache-control"] == "no-store"


async def test_mutacion_sin_x_requested_with_es_rechazada(static_dir: Path) -> None:
    async with make_client(static_dir) as c:
        r = await c.post("/api/auth/login", json={})
        assert r.status_code == 403
        r2 = await c.post(
            "/api/auth/login", json={}, headers={"X-Requested-With": "XMLHttpRequest"}
        )
        assert r2.status_code != 403  # pasa el filtro (la ruta aún no existe → 404/405)


async def test_sin_build_muestra_aviso(tmp_path: Path) -> None:
    async with make_client(tmp_path) as c:
        r = await c.get("/")
    assert r.status_code == 503
    assert "pnpm build:admin" in r.text


async def test_telemetria_apagada(app: FastAPI, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FASTAPI_OTEL_AUTO_CONFIGURE", "true")
    cfg = app._telemetry  # noqa: SLF001
    assert not (cfg["tracing"] or cfg["metrics"] or cfg["logs"] or cfg["auto_configure"])
    assert app._native_telemetry.enabled() is False  # noqa: SLF001
