import asyncio
import sys

import httpx
import pytest
from fastapi import FastAPI

from app import create_admin as cli
from app.config import Settings
from tests.conftest import JEFE, login

EMAIL = "Nuevo.Usuario@ejemplo.com"


@pytest.fixture
def run_cli(app: FastAPI, test_db_url: str, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(cli, "get_settings", lambda: Settings(database_url=test_db_url))

    async def run(args: list[str], answers: list[str]) -> None:
        replies = iter(answers)
        monkeypatch.setattr(cli.getpass, "getpass", lambda _prompt="": next(replies))
        monkeypatch.setattr(sys, "argv", ["create_admin", *args])
        await asyncio.to_thread(cli.main)

    return run


async def test_crea_admin_con_correo_y_puede_entrar(run_cli, client: httpx.AsyncClient) -> None:
    await run_cli([EMAIL, "Nuevo Usuario"], ["temporal123", "temporal123", "5678", "5678"])
    r = await login(client, EMAIL.lower(), "temporal123")
    assert r.status_code == 200
    assert r.json()["role"] == "ADMIN"
    assert r.json()["must_change_credentials"] is True


async def test_rechaza_pin_repetido_y_confirmacion_distinta(run_cli) -> None:
    with pytest.raises(SystemExit, match="PIN"):
        await run_cli(["otro", "Otro"], ["temporal123", "temporal123", JEFE["pin"], JEFE["pin"]])
    with pytest.raises(SystemExit, match="No coinciden"):
        await run_cli(["otro", "Otro"], ["temporal123", "distinta123"])
