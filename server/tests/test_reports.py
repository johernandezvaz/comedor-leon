from datetime import date, datetime

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.services.reports import ReportFilters, by_date, by_employee

from .conftest import JEFE, Kiosk, add_employee, login


async def _scenario(app: FastAPI, kiosk: Kiosk, clock: FixedClock) -> None:
    """15/09: 2 desayunos + 1 visitante en desayuno, 1 comida, 2 visitantes en cena.
    16/09: 1 cena. 17/09: nada."""
    await add_employee(app, "1001", "Ana", "Calidad")
    await add_employee(app, "1002", "Beto", "Producción")
    clock.set(datetime(2026, 9, 15, 7, 0))
    await kiosk.register("1001")
    await kiosk.register("1002")
    await kiosk.visitor(JEFE["pin"], "Auditor")
    clock.set(datetime(2026, 9, 15, 13, 0))
    await kiosk.register("1001")
    clock.set(datetime(2026, 9, 15, 20, 0))
    await kiosk.visitor(JEFE["pin"])
    await kiosk.visitor(JEFE["pin"])
    clock.set(datetime(2026, 9, 16, 20, 0))
    await kiosk.register("1002")


async def test_totales_por_fecha_con_visitantes(app: FastAPI, kiosk: Kiosk, clock: FixedClock, db: AsyncSession) -> None:
    await _scenario(app, kiosk, clock)
    rows, totals = await by_date(db, ReportFilters(date(2026, 9, 15), date(2026, 9, 17)))
    as_tuples = [(r.service_date.day, r.total, r.desayuno, r.comida, r.cena, r.visitors) for r in rows]
    assert as_tuples == [(15, 6, 3, 1, 2, 3), (16, 1, 0, 0, 1, 0), (17, 0, 0, 0, 0, 0)]
    assert (totals.total, totals.desayuno, totals.comida, totals.cena, totals.visitors) == (7, 3, 1, 3, 3)


async def test_filtros(app: FastAPI, kiosk: Kiosk, clock: FixedClock, db: AsyncSession) -> None:
    await _scenario(app, kiosk, clock)
    rng = (date(2026, 9, 15), date(2026, 9, 16))
    _, t = await by_date(db, ReportFilters(*rng, type="VISITOR"))
    assert (t.total, t.visitors) == (3, 3)
    _, t = await by_date(db, ReportFilters(*rng, department="Producción"))
    assert t.total == 2
    _, t = await by_date(db, ReportFilters(*rng, shift_code="CENA"))
    assert (t.total, t.visitors) == (3, 2)
    rows, total = await by_employee(db, ReportFilters(*rng, employee_number="1001"))
    assert total == 2 and {r.shift_code for r in rows} == {"DESAYUNO", "COMIDA"}


async def test_reporte_por_empleado_incluye_quien_autorizo(app: FastAPI, kiosk: Kiosk, clock: FixedClock, db: AsyncSession) -> None:
    await _scenario(app, kiosk, clock)
    rows, total = await by_employee(db, ReportFilters(date(2026, 9, 15), date(2026, 9, 15), type="VISITOR"))
    assert total == 3
    assert all(r.employee_number is None and r.authorized_by_name == "Jefe de Servicios" for r in rows)
    assert rows[0].visitor_name == "Auditor"
    assert [r.folio for r in rows] == sorted(r.folio for r in rows)


async def test_dashboard_del_dia(app: FastAPI, client: AsyncClient, kiosk: Kiosk, clock: FixedClock) -> None:
    await _scenario(app, kiosk, clock)
    clock.set(datetime(2026, 9, 15, 21, 0))
    await login(client, JEFE["username"], JEFE["password"])
    body = (await client.get("/api/dashboard/summary")).json()
    assert body["service_date"] == "2026-09-15"
    today = body["today"]
    assert (today["total"], today["desayuno"], today["comida"], today["cena"], today["visitors"]) == (6, 3, 1, 2, 3)
    assert len(body["recent"]) == 6
    assert body["recent"][0]["folio"] == "202609150006"  # más reciente primero


async def test_rango_invalido(client: AsyncClient) -> None:
    await login(client, JEFE["username"], JEFE["password"])
    r = await client.get("/api/reports/by-date", params={"date_from": "2026-09-30", "date_to": "2026-09-01"})
    assert r.status_code == 422
    assert r.json()["field"] == "date_to"
