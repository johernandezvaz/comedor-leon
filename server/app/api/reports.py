from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.deps import DB, ClockDep, Viewer
from app.schemas import ByDateOut, DashboardOut, DayTotalsOut, RecordOut, RecordPageOut, RecordType, ShiftCode
from app.services import reports

router = APIRouter(tags=["reports"])


def filters(
    date_from: date,
    date_to: date,
    employee_number: Annotated[str | None, Query(pattern=r"^[0-9]{1,8}$")] = None,
    department: Annotated[str | None, Query(max_length=100)] = None,
    shift_code: ShiftCode | None = None,
    type: RecordType | None = None,
) -> reports.ReportFilters:
    return reports.ReportFilters(date_from, date_to, employee_number, department, shift_code, type)


Filters = Annotated[reports.ReportFilters, Depends(filters)]


@router.get("/api/reports/by-date", response_model=ByDateOut)
async def by_date(_: Viewer, f: Filters, db: DB) -> ByDateOut:
    rows, totals = await reports.by_date(db, f)
    return ByDateOut(rows=[DayTotalsOut.model_validate(r) for r in rows], totals=DayTotalsOut.model_validate(totals))


@router.get("/api/reports/by-employee", response_model=RecordPageOut)
async def by_employee(
    _: Viewer, f: Filters, db: DB,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> RecordPageOut:
    rows, total = await reports.by_employee(db, f, limit, offset)
    return RecordPageOut(items=[RecordOut.model_validate(r) for r in rows], total=total)


@router.get("/api/dashboard/summary", response_model=DashboardOut)
async def dashboard(_: Viewer, db: DB, clock: ClockDep) -> DashboardOut:
    today = clock.now().date()
    f = reports.ReportFilters(today, today)
    (day,), _totals = await reports.by_date(db, f)
    recent, _count = await reports.by_employee(db, f, limit=20, newest_first=True)
    return DashboardOut(
        service_date=today,
        today=DayTotalsOut.model_validate(day),
        recent=[RecordOut.model_validate(r) for r in recent],
    )
