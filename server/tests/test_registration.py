from datetime import datetime

import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.models import MealRecord

from .conftest import TZ, Kiosk, add_employee


async def test_empleado_inexistente(kiosk: Kiosk) -> None:
    r = await kiosk.register("5555")
    assert r["outcome"] == "NOT_FOUND"
    assert r["tone"] == "error"
    assert (r["message"], r["detail"]) == ("Acceso denegado", "Empleado no registrado.")


async def test_empleado_inactivo(app: FastAPI, kiosk: Kiosk) -> None:
    await add_employee(app, "1001", status="INACTIVE")
    r = await kiosk.register("1001")
    assert r["outcome"] == "INACTIVE"
    assert r["detail"] == "Empleado inactivo."


async def test_fuera_de_horario(app: FastAPI, kiosk: Kiosk, clock: FixedClock) -> None:
    await add_employee(app, "1001")
    clock.set(datetime(2026, 9, 15, 11, 30))
    r = await kiosk.register("1001")
    assert r["outcome"] == "OUT_OF_HOURS"
    assert r["detail"] == "Fuera del horario permitido."


async def test_exito_devuelve_ticket(app: FastAPI, kiosk: Kiosk) -> None:
    await add_employee(app, "1001", "Juan Pérez García", "Producción")
    r = await kiosk.register("1001")
    assert r["outcome"] == "SUCCESS"
    assert r["message"] == "¡Buen provecho!"
    t = r["ticket"]
    assert t["folio"] == "202609150001"
    assert (t["employee_number"], t["name"], t["department"]) == ("1001", "Juan Pérez García", "Producción")
    assert (t["shift_code"], t["service_date"]) == ("DESAYUNO", "2026-09-15")
    assert t["created_at"].startswith("2026-09-15T08:15:00-06:00")
    assert (t["company_title"], t["footer"]) == ("COMEDOR DEMO", "¡Buen provecho!")


async def test_ceros_a_la_izquierda(app: FastAPI, kiosk: Kiosk) -> None:
    await add_employee(app, "1001")
    assert (await kiosk.register("00001001"))["outcome"] == "SUCCESS"


async def test_duplicado_en_el_mismo_turno(app: FastAPI, kiosk: Kiosk, clock: FixedClock) -> None:
    await add_employee(app, "1001", "Juan Pérez")
    assert (await kiosk.register("1001"))["outcome"] == "SUCCESS"
    clock.set(datetime(2026, 9, 15, 10, 50))
    r = await kiosk.register("1001")
    assert r["outcome"] == "DUPLICATE"
    assert r["tone"] == "warning"
    assert r["message"] == "Ya cuenta con un registro para este turno"


async def test_tres_turnos_el_mismo_dia(app: FastAPI, kiosk: Kiosk, clock: FixedClock) -> None:
    await add_employee(app, "1001")
    for hh in (7, 13, 20):
        clock.set(datetime(2026, 9, 15, hh, 0))
        r = await kiosk.register("1001")
        assert r["outcome"] == "SUCCESS", r
    clock.set(datetime(2026, 9, 16, 7, 0))
    assert (await kiosk.register("1001"))["outcome"] == "SUCCESS"


async def test_numero_de_visitante_abre_flujo(kiosk: Kiosk) -> None:
    r = await kiosk.register("9999")
    assert r["outcome"] == "VISITOR_REQUIRED"
    assert r["ticket"] is None


async def test_snapshot_no_cambia_al_editar_empleado(app: FastAPI, kiosk: Kiosk, db: AsyncSession) -> None:
    emp_id = await add_employee(app, "1001", "Nombre Original", "Calidad")
    await kiosk.register("1001")
    from app.models import Employee

    emp = await db.get(Employee, emp_id)
    assert emp is not None
    emp.full_name, emp.department = "Nombre Nuevo", "Almacén"
    await db.commit()
    rec = await db.scalar(select(MealRecord))
    assert rec is not None
    assert (rec.name_snapshot, rec.department_snapshot) == ("Nombre Original", "Calidad")


async def test_indice_unico_en_bd_impide_duplicado(app: FastAPI, db: AsyncSession) -> None:
    """La garantía no depende del código: la BD rechaza el segundo registro del mismo turno."""
    emp_id = await add_employee(app, "1001")
    now = datetime(2026, 9, 15, 8, 0, tzinfo=TZ)
    for folio in ("202609150001", "202609150002"):
        db.add(MealRecord(folio=folio, type="EMPLOYEE", employee_id=emp_id, employee_number_snapshot="1001",
                          name_snapshot="x", department_snapshot="y", shift_code="DESAYUNO",
                          service_date=now.date(), created_at=now))
    with pytest.raises(IntegrityError, match="uq_meal_employee_shift_day"):
        await db.commit()


async def test_check_de_tipo_en_bd(db: AsyncSession) -> None:
    now = datetime(2026, 9, 15, 8, 0, tzinfo=TZ)
    db.add(MealRecord(folio="202609150009", type="VISITOR", shift_code="DESAYUNO",
                      service_date=now.date(), created_at=now))  # visitante sin authorized_by
    with pytest.raises(IntegrityError, match="meal_type_fields"):
        await db.commit()
