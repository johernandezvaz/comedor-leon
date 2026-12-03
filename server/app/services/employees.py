"""Alta y edición de empleados. La baja es lógica (INACTIVE), nunca DELETE."""

import re
from dataclasses import dataclass

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.errors import NotFoundError, ValidationFailed
from app.models import Employee

_DIGITS = re.compile(r"^[0-9]{1,8}$")


def normalize_employee_number(raw: str) -> str:
    """'00123' → '123'. Lanza ValidationFailed si no son 1–8 dígitos o es cero."""
    value = raw.strip()
    if not _DIGITS.fullmatch(value):
        raise ValidationFailed("El número de empleado debe tener de 1 a 8 dígitos.", field="employee_number")
    value = value.lstrip("0")
    if not value:
        raise ValidationFailed("El número de empleado no puede ser cero.", field="employee_number")
    return value


@dataclass
class EmployeeInput:
    employee_number: str
    full_name: str
    department: str


async def _visitor_number(db: AsyncSession) -> str:
    from app.services import settings_store  # evita import circular

    return str(await settings_store.get(db, "visitor_number"))


async def check_number_available(db: AsyncSession, number: str, *, exclude_id: int | None = None) -> str:
    """Devuelve el número normalizado o lanza si está ocupado / es el de visitante."""
    number = normalize_employee_number(number)
    if number == await _visitor_number(db):
        raise ValidationFailed(
            "Ese número está reservado para visitantes (Ajustes).", field="employee_number"
        )
    stmt = select(Employee.id).where(Employee.employee_number == number)
    if exclude_id is not None:
        stmt = stmt.where(Employee.id != exclude_id)
    if await db.scalar(stmt) is not None:
        raise ValidationFailed("Ya existe un empleado con ese número.", field="employee_number")
    return number


def _clean(data: EmployeeInput) -> tuple[str, str]:
    name = " ".join(data.full_name.split())
    dept = " ".join(data.department.split())
    if not name:
        raise ValidationFailed("El nombre es obligatorio.", field="full_name")
    if not dept:
        raise ValidationFailed("El departamento es obligatorio.", field="department")
    if len(name) > 160:
        raise ValidationFailed("Nombre demasiado largo.", field="full_name")
    if len(dept) > 100:
        raise ValidationFailed("Departamento demasiado largo.", field="department")
    return name, dept


async def create_employee(db: AsyncSession, clock: Clock, data: EmployeeInput) -> Employee:
    number = await check_number_available(db, data.employee_number)
    name, dept = _clean(data)
    now = clock.now()
    emp = Employee(
        employee_number=number, full_name=name, department=dept, status="ACTIVE",
        created_at=now, updated_at=now,
    )
    db.add(emp)
    await db.flush()
    return emp


async def update_employee(db: AsyncSession, clock: Clock, emp_id: int, data: EmployeeInput) -> Employee:
    emp = await db.get(Employee, emp_id)
    if emp is None:
        raise NotFoundError("Empleado no encontrado.")
    emp.employee_number = await check_number_available(db, data.employee_number, exclude_id=emp_id)
    emp.full_name, emp.department = _clean(data)
    emp.updated_at = clock.now()
    await db.flush()
    return emp


async def set_status(db: AsyncSession, clock: Clock, emp_id: int, active: bool) -> Employee:
    emp = await db.get(Employee, emp_id)
    if emp is None:
        raise NotFoundError("Empleado no encontrado.")
    emp.status = "ACTIVE" if active else "INACTIVE"
    emp.updated_at = clock.now()
    await db.flush()
    return emp


async def departments(db: AsyncSession) -> list[str]:
    rows = await db.scalars(
        select(Employee.department).group_by(Employee.department).order_by(func.lower(Employee.department))
    )
    return list(rows)


@dataclass
class EmployeeQuery:
    q: str | None = None  # número (prefijo) o parte del nombre
    department: str | None = None
    status: str | None = None  # ACTIVE | INACTIVE


async def search(db: AsyncSession, f: EmployeeQuery, limit: int, offset: int) -> tuple[list[Employee], int]:
    stmt = select(Employee)
    if f.q:
        term = " ".join(f.q.split())
        digits = term.lstrip("0")
        conds = [Employee.full_name.ilike(f"%{_escape_like(term)}%", escape="\\")]
        if term.isdigit() and digits:
            conds.append(Employee.employee_number.startswith(digits, autoescape=True))
        stmt = stmt.where(or_(*conds))
    if f.department:
        stmt = stmt.where(Employee.department == f.department)
    if f.status:
        stmt = stmt.where(Employee.status == f.status)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    # Orden numérico: '99' antes que '100'.
    rows = await db.scalars(
        stmt.order_by(func.length(Employee.employee_number), Employee.employee_number).limit(limit).offset(offset)
    )
    return list(rows), total


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")
