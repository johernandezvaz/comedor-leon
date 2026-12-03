from datetime import date, timedelta
from typing import Annotated

from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select

from app.deps import DB, ClockDep, Viewer, client_ip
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
from app.services import excel_report, reports, settings_store
from app.services.audit import audit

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


XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_TYPE_LABEL = {"EMPLOYEE": "Empleados", "VISITOR": "Visitantes"}


@lru_cache(maxsize=2)
def _logo(path: Path) -> bytes | None:
    return excel_report.load_logo(path)


def describe_filters(f: reports.ReportFilters) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    if f.employee_number:
        out.append(("Número de empleado", f.employee_number.lstrip("0")))
    if f.department:
        out.append(("Departamento", f.department))
    if f.shift_code:
        out.append(("Turno", excel_report.SHIFT_LABEL.get(f.shift_code, f.shift_code)))
    if f.type:
        out.append(("Tipo", _TYPE_LABEL.get(f.type, f.type)))
    return out


@router.get(
    "/api/reports/export.xlsx",
    response_class=Response,
    responses={200: {"content": {XLSX: {}}, "description": "Libro de Excel"}, 422: {}},
)
async def export_xlsx(ctx: Viewer, f: Filters, request: Request, db: DB, clock: ClockDep) -> Response:
    """Reporte completo (resumen, por fecha y por empleado) con los mismos filtros que Registros."""
    days, totals = await reports.by_date(db, f)
    rows, _count = await reports.by_employee(db, f)
    meta = excel_report.ReportMeta(
        company_title=str(await settings_store.get(db, "company_title")),
        date_from=f.date_from,
        date_to=f.date_to,
        generated_at=clock.now(),
        generated_by=ctx.admin.full_name,
        filters=describe_filters(f),
        logo_png=_logo(request.app.state.settings.report_logo_path),
    )
    audit(db, clock, action="export", entity="report", admin_id=ctx.admin.id,
          details={"date_from": f.date_from.isoformat(), "date_to": f.date_to.isoformat(),
                   "filters": dict(meta.filters), "rows": len(rows)},
          ip=client_ip(request))
    await db.commit()
    data = await run_in_threadpool(excel_report.build_workbook, meta, days, totals, rows, clock.tz)
    name = excel_report.filename(f.date_from, f.date_to)
    return Response(
        data,
        media_type=XLSX,
        headers={"Content-Disposition": f"attachment; filename=\"{name}\"; filename*=UTF-8''{quote(name)}"},
    )
