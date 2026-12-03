"""Pruebas contra PostgreSQL real.

La base de TEST_DATABASE_URL (debe terminar en _test) se borra y se recrea una vez por corrida,
se migra con Alembic (así también se prueba la migración) y se vacía antes de cada prueba.
"""

import asyncio
import os

# Antes de importar app: bcrypt rápido y entorno de pruebas (las variables de entorno ganan a .env).
os.environ["ENV"] = "test"
os.environ["BCRYPT_ROUNDS"] = "4"

from collections.abc import AsyncIterator, Iterator  # noqa: E402
from dataclasses import dataclass  # noqa: E402
from datetime import datetime  # noqa: E402
from pathlib import Path  # noqa: E402
from zoneinfo import ZoneInfo  # noqa: E402

import httpx  # noqa: E402
import psycopg  # noqa: E402
import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.clock import FixedClock  # noqa: E402
from app.config import SERVER_DIR, Settings, get_settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import Employee  # noqa: E402
from app.seed import seed_base  # noqa: E402
from app.services.admins import create_admin  # noqa: E402
from app.services.devices import create_device  # noqa: E402

TZ = ZoneInfo("America/Mexico_City")
XRW = {"X-Requested-With": "XMLHttpRequest"}

TABLES = (
    "print_jobs, meal_records, folio_counters, sessions, audit_log, login_attempts, "
    "devices, employees, admins, shifts, settings"
)

# Administrador listo para usar en pruebas (sin cambio obligatorio).
JEFE = {"username": "jefe", "password": "secreta123", "pin": "4321"}
VIEWER = {"username": "consulta", "password": "consulta123"}


def pytest_asyncio_loop_factories(config: pytest.Config, item: pytest.Item) -> dict[str, object]:
    # psycopg async no soporta el ProactorEventLoop de Windows.
    return {"selector": asyncio.SelectorEventLoop}


@pytest.fixture(scope="session")
def test_db_url() -> Iterator[str]:
    url = get_settings().test_database_url
    if not url:
        pytest.exit("Falta TEST_DATABASE_URL en server/.env (ver DEPLOY.md).", returncode=2)
    parsed = make_url(url)
    name = parsed.database or ""
    if not name.endswith("_test"):
        pytest.exit(f"Por seguridad, la base de pruebas debe terminar en _test (es '{name}').", returncode=2)

    maint = parsed.set(drivername="postgresql", database="postgres").render_as_string(hide_password=False)
    with psycopg.connect(maint, autocommit=True) as conn:
        conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        conn.execute(f'CREATE DATABASE "{name}"')

    cfg = Config(str(SERVER_DIR / "alembic.ini"))
    cfg.attributes["url"] = url
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")
    yield url


@pytest.fixture
def clock() -> FixedClock:
    # Martes 15/09/2026 08:15 → turno DESAYUNO
    return FixedClock(TZ, datetime(2026, 9, 15, 8, 15))


@pytest.fixture
async def app(test_db_url: str, clock: FixedClock, tmp_path: Path) -> AsyncIterator[FastAPI]:
    application = create_app(Settings(env="test", static_dir=tmp_path), clock=clock, database_url=test_db_url)
    async with application.state.sessionmaker() as db:
        await db.execute(text(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE"))
        await seed_base(db)
        await create_admin(db, username=JEFE["username"], full_name="Jefe de Servicios", role="ADMIN",
                           password=JEFE["password"], pin=JEFE["pin"], must_change=False)
        await create_admin(db, username=VIEWER["username"], full_name="Consulta RH", role="VIEWER",
                           password=VIEWER["password"], pin=None, must_change=False)
        await db.commit()
    yield application
    await application.state.bus.stop()
    await application.state.engine.dispose()


@pytest.fixture
async def db(app: FastAPI) -> AsyncIterator[AsyncSession]:
    async with app.state.sessionmaker() as session:
        yield session


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test", headers=XRW) as c:
        yield c


@dataclass
class Kiosk:
    """Cliente de una tablet: añade el token Bearer a cada petición."""

    client: httpx.AsyncClient
    token: str
    device_id: int

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}

    async def register(self, number: str) -> dict:
        r = await self.client.post("/api/kiosk/register", json={"employee_number": number}, headers=self.headers)
        assert r.status_code == 200, r.text
        return r.json()

    async def visitor(self, pin: str, name: str | None = None) -> dict:
        r = await self.client.post(
            "/api/kiosk/visitor", json={"pin": pin, "visitor_name": name}, headers=self.headers
        )
        assert r.status_code == 200, r.text
        return r.json()


async def new_kiosk(app: FastAPI, client: httpx.AsyncClient, name: str = "Tablet 1") -> Kiosk:
    async with app.state.sessionmaker() as s:
        dev, token = await create_device(s, name, None)
        await s.commit()
        return Kiosk(client, token, dev.id)


@pytest.fixture
async def kiosk(app: FastAPI, client: httpx.AsyncClient) -> Kiosk:
    return await new_kiosk(app, client)


async def add_employee(
    app: FastAPI, number: str, name: str = "Empleado Prueba", dept: str = "Producción", status: str = "ACTIVE"
) -> int:
    async with app.state.sessionmaker() as s:
        now = datetime(2026, 1, 1, tzinfo=TZ)
        emp = Employee(employee_number=number, full_name=name, department=dept, status=status,
                       created_at=now, updated_at=now)
        s.add(emp)
        await s.commit()
        return emp.id


async def login(client: httpx.AsyncClient, username: str, password: str) -> httpx.Response:
    return await client.post("/api/auth/login", json={"username": username, "password": password})
