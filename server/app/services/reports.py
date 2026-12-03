"""Reportes por fecha y por empleado (los visitantes se incluyen y se cuentan aparte)."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.errors import ValidationFailed
from app.models import Admin, MealRecord

MAX_RANGE_DAYS = 366


@dataclass
class ReportFilters:
    date_from: date
    date_to: date
    employee_number: str | None = None
    department: str | None = None
    shift_code: str | None = None
    type: str | None = None  # EMPLOYEE | VISITOR

    def validate(self) -> None:
        if self.date_to < self.date_from:
            raise ValidationFailed("La fecha final es anterior a la inicial.", field="date_to")
        if (self.date_to - self.date_from).days >= MAX_RANGE_DAYS:
            raise ValidationFailed("El rango máximo es de un año.", field="date_to")


def apply_filters(stmt: Select, f: ReportFilters) -> Select:  # type: ignore[type-arg]
    stmt = stmt.where(MealRecord.service_date >= f.date_from, MealRecord.service_date <= f.date_to)
    if f.employee_number:
        stmt = stmt.where(MealRecord.employee_number_snapshot == f.employee_number.lstrip("0"))
    if f.department:
        stmt = stmt.where(MealRecord.department_snapshot == f.department)
    if f.shift_code:
        stmt = stmt.where(MealRecord.shift_code == f.shift_code)
    if f.type:
        stmt = stmt.where(MealRecord.type == f.type)
    return stmt


@dataclass
class DayTotals:
    service_date: date
    total: int = 0
    desayuno: int = 0
    comida: int = 0
    cena: int = 0
    visitors: int = 0


async def by_date(db: AsyncSession, f: ReportFilters) -> tuple[list[DayTotals], DayTotals]:
    """Una fila por cada día del rango (incluye días en cero) + fila de totales."""
    f.validate()
    c = func.count()
    stmt = apply_filters(
        select(
            MealRecord.service_date,
            c,
            c.filter(MealRecord.shift_code == "DESAYUNO"),
            c.filter(MealRecord.shift_code == "COMIDA"),
            c.filter(MealRecord.shift_code == "CENA"),
            c.filter(MealRecord.type == "VISITOR"),
        ).group_by(MealRecord.service_date),
        f,
    )
    found = {r[0]: DayTotals(*r) for r in (await db.execute(stmt)).all()}
    days: list[DayTotals] = []
    d = f.date_from
    while d <= f.date_to:
        days.append(found.get(d, DayTotals(d)))
        d += timedelta(days=1)
    totals = DayTotals(f.date_from)
    for row in days:
        totals.total += row.total
        totals.desayuno += row.desayuno
        totals.comida += row.comida
        totals.cena += row.cena
        totals.visitors += row.visitors
    return days, totals


@dataclass
class RecordRow:
    id: int
    folio: str
    type: str
    employee_number: str | None
    name: str | None
    department: str | None
    visitor_name: str | None
    authorized_by_name: str | None
    shift_code: str
    service_date: date
    created_at: datetime
    printed: bool


async def by_employee(
    db: AsyncSession, f: ReportFilters, limit: int | None = None, offset: int = 0, *, newest_first: bool = False
) -> tuple[list[RecordRow], int]:
    f.validate()
    authorizer = aliased(Admin)
    base = apply_filters(select(MealRecord.id), f)
    total = await db.scalar(select(func.count()).select_from(base.subquery())) or 0
    stmt = apply_filters(
        select(MealRecord, authorizer.full_name)
        .outerjoin(authorizer, authorizer.id == MealRecord.authorized_by)
        .order_by(
            *(
                (MealRecord.created_at.desc(), MealRecord.id.desc())
                if newest_first
                else (MealRecord.created_at, MealRecord.id)
            )
        ),
        f,
    ).offset(offset)
    if limit is not None:
        stmt = stmt.limit(limit)
    rows = [
        RecordRow(
            id=r.id, folio=r.folio, type=r.type, employee_number=r.employee_number_snapshot,
            name=r.name_snapshot, department=r.department_snapshot, visitor_name=r.visitor_name,
            authorized_by_name=auth_name, shift_code=r.shift_code, service_date=r.service_date,
            created_at=r.created_at, printed=r.printed,
        )
        for r, auth_name in (await db.execute(stmt)).all()
    ]
    return rows, total
