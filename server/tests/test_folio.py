import asyncio
from datetime import datetime

from fastapi import FastAPI
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.models import FolioCounter, MealRecord

from .conftest import JEFE, Kiosk, add_employee


async def test_folio_consecutivo_compartido(app: FastAPI, kiosk: Kiosk) -> None:
    await add_employee(app, "1001")
    await add_employee(app, "1002")
    a = (await kiosk.register("1001"))["ticket"]["folio"]
    b = (await kiosk.visitor(JEFE["pin"]))["ticket"]["folio"]
    c = (await kiosk.register("1002"))["ticket"]["folio"]
    assert [a, b, c] == ["202609150001", "202609150002", "202609150003"]


async def test_folio_reinicia_cada_dia(app: FastAPI, kiosk: Kiosk, clock: FixedClock) -> None:
    await add_employee(app, "1001")
    await kiosk.register("1001")
    await kiosk.visitor(JEFE["pin"])
    clock.set(datetime(2026, 9, 16, 7, 0))
    assert (await kiosk.register("1001"))["ticket"]["folio"] == "202609160001"


async def test_rechazo_no_consume_folio(app: FastAPI, kiosk: Kiosk) -> None:
    await add_employee(app, "1001")
    await add_employee(app, "1002")
    await kiosk.register("1001")
    await kiosk.register("1001")  # duplicado
    await kiosk.register("7777")  # inexistente
    assert (await kiosk.register("1002"))["ticket"]["folio"] == "202609150002"


async def test_concurrencia_20_empleados_distintos(app: FastAPI, kiosk: Kiosk, db: AsyncSession) -> None:
    numbers = [str(2000 + i) for i in range(20)]
    for n in numbers:
        await add_employee(app, n)
    results = await asyncio.gather(*(kiosk.register(n) for n in numbers))
    assert all(r["outcome"] == "SUCCESS" for r in results)
    folios = sorted(r["ticket"]["folio"] for r in results)
    assert folios == [f"20260915{i:04d}" for i in range(1, 21)]
    assert await db.scalar(select(FolioCounter.last_seq)) == 20


async def test_concurrencia_mismo_empleado_no_duplica(app: FastAPI, kiosk: Kiosk, db: AsyncSession) -> None:
    await add_employee(app, "1001")
    results = await asyncio.gather(*(kiosk.register("1001") for _ in range(20)))
    outcomes = [r["outcome"] for r in results]
    assert outcomes.count("SUCCESS") == 1
    assert outcomes.count("DUPLICATE") == 19
    assert await db.scalar(select(func.count()).select_from(MealRecord)) == 1
    # Los intentos revertidos no dejan huecos en el consecutivo.
    assert await db.scalar(select(FolioCounter.last_seq)) == 1


async def test_concurrencia_mixta(app: FastAPI, kiosk: Kiosk, db: AsyncSession) -> None:
    """Empleados repetidos + visitantes en paralelo: folios únicos y sin duplicar turno."""
    for n in ("3001", "3002", "3003", "3004", "3005"):
        await add_employee(app, n)
    calls = [kiosk.register(n) for n in ("3001", "3002", "3003", "3004", "3005") * 3]
    calls += [kiosk.visitor(JEFE["pin"]) for _ in range(5)]
    results = await asyncio.gather(*calls)
    ok = [r for r in results if r["outcome"] == "SUCCESS"]
    assert len(ok) == 10  # 5 empleados (una vez cada uno) + 5 visitantes
    folios = [r["ticket"]["folio"] for r in ok]
    assert len(set(folios)) == 10
    assert sorted(folios) == [f"20260915{i:04d}" for i in range(1, 11)]
