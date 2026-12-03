import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.errors import BusinessError, ValidationFailed
from app.models import Admin
from app.services import admins, settings_store
from app.services.employees import EmployeeInput, create_employee, normalize_employee_number, update_employee

from .conftest import add_employee


def test_normaliza_numero() -> None:
    assert normalize_employee_number("00123") == "123"
    for bad in ("", "0", "000", "12a", "123456789"):
        with pytest.raises(ValidationFailed):
            normalize_employee_number(bad)


async def test_numero_unico(db: AsyncSession, clock: FixedClock) -> None:
    await create_employee(db, clock, EmployeeInput("123", "Ana", "Calidad"))
    await db.commit()
    with pytest.raises(ValidationFailed, match="Ya existe"):
        await create_employee(db, clock, EmployeeInput("00123", "Otra", "Calidad"))


async def test_editar_sin_conflicto_consigo_mismo(db: AsyncSession, clock: FixedClock) -> None:
    emp = await create_employee(db, clock, EmployeeInput("123", "Ana", "Calidad"))
    other = await create_employee(db, clock, EmployeeInput("124", "Beto", "Calidad"))
    await db.commit()
    await update_employee(db, clock, emp.id, EmployeeInput("123", "Ana María", "Calidad"))
    with pytest.raises(ValidationFailed):
        await update_employee(db, clock, other.id, EmployeeInput("123", "Beto", "Calidad"))


async def test_empleado_no_puede_usar_numero_de_visitante(db: AsyncSession, clock: FixedClock) -> None:
    with pytest.raises(ValidationFailed, match="visitantes"):
        await create_employee(db, clock, EmployeeInput("9999", "Ana", "Calidad"))


async def test_numero_de_visitante_no_puede_ser_de_empleado(app: FastAPI, db: AsyncSession) -> None:
    await add_employee(app, "1001")
    with pytest.raises(ValidationFailed, match="coincide"):
        await settings_store.update(db, {"visitor_number": "1001"})
    updated = await settings_store.update(db, {"visitor_number": "08888"})
    assert updated["visitor_number"] == "8888"


async def test_pin_unico_entre_admins(db: AsyncSession) -> None:
    with pytest.raises(ValidationFailed, match="PIN"):
        await admins.create_admin(db, username="otro", full_name="Otro", role="ADMIN",
                                  password="clave-segura", pin="4321")


async def test_no_desactivar_al_ultimo_admin_ni_a_uno_mismo(db: AsyncSession) -> None:
    jefe = await db.scalar(select(Admin).where(Admin.username == "jefe"))
    initial = await db.scalar(select(Admin).where(Admin.username == "admin"))
    assert jefe is not None and initial is not None
    with pytest.raises(BusinessError, match="sí mismo"):
        await admins.set_active(db, jefe, jefe.id, False)
    await admins.set_active(db, jefe, initial.id, False)
    await db.commit()
    viewer = await db.scalar(select(Admin).where(Admin.username == "consulta"))
    assert viewer is not None
    with pytest.raises(BusinessError, match="último"):
        await admins.set_active(db, viewer, jefe.id, False)
