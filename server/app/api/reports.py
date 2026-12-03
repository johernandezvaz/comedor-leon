from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.deps import DB, ClockDep, Viewer
from app.models import Device
from app.schemas import (
    ByDateOut,
    DashboardOut,
    DayTotalsOut,
    DeviceStatusOut,
    RecordOut,
    RecordPageOut,
    RecordType,
    ShiftCode,
)
from app.services import reports

# El kiosko manda heartbeat cada 10 s: 30 s sin noticias = desconectado.
ONLINE_WINDOW = timedelta(seconds=30)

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
    newest_first: bool = False,
) -> RecordPageOut:
    rows, total = await reports.by_employee(db, f, limit, offset, newest_first=newest_first)
    return RecordPageOut(items=[RecordOut.model_validate(r) for r in rows], total=total)


@router.get("/api/dashboard/summary", response_model=DashboardOut)
async def dashboard(_: Viewer, db: DB, clock: ClockDep) -> DashboardOut:
    today = clock.now().date()
    f = reports.ReportFilters(today, today)
    (day,), _totals = await reports.by_date(db, f)
    recent, _count = await reports.by_employee(db, f, limit=20, newest_first=True)
    now = clock.now()
    devices = await db.scalars(select(Device).where(Device.is_active.is_(True)).order_by(Device.name))
    return DashboardOut(
        service_date=today,
        today=DayTotalsOut.model_validate(day),
        recent=[RecordOut.model_validate(r) for r in recent],
        devices=[
            DeviceStatusOut(
                id=d.id, name=d.name, last_seen_at=d.last_seen_at,
                online=d.last_seen_at is not None and now - d.last_seen_at <= ONLINE_WINDOW,
                printer_status=d.printer_status, printer_detail=d.printer_detail,
            )
            for d in devices
        ],
    )
