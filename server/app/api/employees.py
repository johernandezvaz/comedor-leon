from typing import Annotated

from fastapi import APIRouter, File, Query, Request, UploadFile

from app.deps import DB, AdminOnly, ClockDep, Viewer, client_ip
from app.errors import ValidationFailed
from app.models import Employee
from app.schemas import (
    EmployeeIn,
    EmployeeOut,
    EmployeePageOut,
    EmployeeStatus,
    ImportApplyIn,
    ImportPreviewOut,
    ImportResultOut,
    ImportRowOut,
    ImportSummaryOut,
    NumberCheckOut,
)
from app.services import employee_import
from app.services import employees as service
from app.services.audit import audit

router = APIRouter(tags=["employees"])


@router.get("/api/departments", response_model=list[str])
async def list_departments(_: Viewer, db: DB) -> list[str]:
    return await service.departments(db)


@router.get("/api/employees", response_model=EmployeePageOut)
async def list_employees(
    _: AdminOnly, db: DB,
    q: Annotated[str | None, Query(max_length=160)] = None,
    department: Annotated[str | None, Query(max_length=100)] = None,
    status: EmployeeStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> EmployeePageOut:
    rows, total = await service.search(db, service.EmployeeQuery(q, department, status), limit, offset)
    return EmployeePageOut(items=[EmployeeOut.model_validate(e) for e in rows], total=total)


@router.get("/api/employees/check-number", response_model=NumberCheckOut)
async def check_number(
    _: AdminOnly, db: DB,
    number: Annotated[str, Query(max_length=20)],
    exclude_id: int | None = None,
) -> NumberCheckOut:
    """Validación en tiempo real del formulario (el alta vuelve a validar)."""
    try:
        normalized = await service.check_number_available(db, number, exclude_id=exclude_id)
    except ValidationFailed as exc:
        return NumberCheckOut(available=False, normalized=None, message=exc.message)
    return NumberCheckOut(available=True, normalized=normalized, message=None)


def _input(body: EmployeeIn) -> service.EmployeeInput:
    return service.EmployeeInput(body.employee_number, body.full_name, body.department)


def _snapshot(emp: Employee) -> dict[str, str]:
    return {"employee_number": emp.employee_number, "full_name": emp.full_name,
            "department": emp.department, "status": emp.status}


@router.post("/api/employees", response_model=EmployeeOut, status_code=201, responses={422: {}})
async def create_employee(body: EmployeeIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> EmployeeOut:
    emp = await service.create_employee(db, clock, _input(body))
    audit(db, clock, action="create", entity="employee", entity_id=emp.id, admin_id=ctx.admin.id,
          details=_snapshot(emp), ip=client_ip(request))
    await db.commit()
    return EmployeeOut.model_validate(emp)


@router.put("/api/employees/{employee_id}", response_model=EmployeeOut, responses={404: {}, 422: {}})
async def update_employee(
    employee_id: int, body: EmployeeIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep
) -> EmployeeOut:
    before = await db.get(Employee, employee_id)
    old = _snapshot(before) if before else None
    emp = await service.update_employee(db, clock, employee_id, _input(body))
    audit(db, clock, action="update", entity="employee", entity_id=emp.id, admin_id=ctx.admin.id,
          details={"before": old, "after": _snapshot(emp)}, ip=client_ip(request))
    await db.commit()
    return EmployeeOut.model_validate(emp)


async def _set_status(employee_id: int, active: bool, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> EmployeeOut:
    emp = await service.set_status(db, clock, employee_id, active)
    audit(db, clock, action="activate" if active else "deactivate", entity="employee", entity_id=emp.id,
          admin_id=ctx.admin.id, details={"employee_number": emp.employee_number}, ip=client_ip(request))
    await db.commit()
    return EmployeeOut.model_validate(emp)


@router.post("/api/employees/{employee_id}/deactivate", response_model=EmployeeOut, responses={404: {}})
async def deactivate(employee_id: int, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> EmployeeOut:
    return await _set_status(employee_id, False, ctx, request, db, clock)


@router.post("/api/employees/{employee_id}/activate", response_model=EmployeeOut, responses={404: {}})
async def activate(employee_id: int, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> EmployeeOut:
    return await _set_status(employee_id, True, ctx, request, db, clock)


@router.post("/api/employees/import/preview", response_model=ImportPreviewOut, responses={422: {}})
async def import_preview(_: AdminOnly, db: DB, file: Annotated[UploadFile, File()]) -> ImportPreviewOut:
    """Lee el archivo y muestra qué pasaría. No guarda nada."""
    data = await file.read(employee_import.MAX_BYTES + 1)
    table = employee_import.read_table(file.filename or "", data)
    rows, summary = await employee_import.classify(db, employee_import.parse_rows(table))
    await db.rollback()
    return ImportPreviewOut(
        filename=file.filename or "",
        rows=[ImportRowOut.model_validate(r) for r in rows],
        summary=ImportSummaryOut.model_validate(summary),
    )


@router.post("/api/employees/import/apply", response_model=ImportResultOut)
async def import_apply(body: ImportApplyIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> ImportResultOut:
    rows = [employee_import.ImportRow(r.row, r.employee_number, r.full_name, r.department) for r in body.rows]
    rows, summary = await employee_import.apply(db, clock, rows)
    audit(db, clock, action="import", entity="employee", admin_id=ctx.admin.id,
          details={"new": summary.new, "update": summary.update, "unchanged": summary.unchanged,
                   "error": summary.error}, ip=client_ip(request))
    await db.commit()
    return ImportResultOut(
        summary=ImportSummaryOut.model_validate(summary),
        errors=[ImportRowOut.model_validate(r) for r in rows if r.action == "ERROR"],
    )
