"""Registro de comidas desde el kiosko (empleados y visitantes).

El orden de validación sigue la especificación: visitante → existe → activo → horario → duplicado.
El turno y la fecha de servicio se calculan SIEMPRE con el reloj del servidor.
"""

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.config import get_settings
from app.errors import ValidationFailed
from app.events import publish
from app.models import Admin, Device, Employee, MealRecord, Shift
from app.services import settings_store
from app.services.employees import normalize_employee_number
from app.services.folio import next_folio
from app.services.passwords import verify_secret
from app.services.shifts import load_shifts, resolve_shift

UNIQUE_SHIFT_INDEX = "uq_meal_employee_shift_day"


class Outcome(StrEnum):
    SUCCESS = "SUCCESS"
    VISITOR_REQUIRED = "VISITOR_REQUIRED"
    NOT_FOUND = "NOT_FOUND"
    INACTIVE = "INACTIVE"
    OUT_OF_HOURS = "OUT_OF_HOURS"
    DUPLICATE = "DUPLICATE"
    WRONG_PIN = "WRONG_PIN"
    LOCKED = "LOCKED"


TONE = {
    Outcome.SUCCESS: "success",
    Outcome.VISITOR_REQUIRED: "info",
    Outcome.NOT_FOUND: "error",
    Outcome.INACTIVE: "error",
    Outcome.OUT_OF_HOURS: "error",
    Outcome.DUPLICATE: "warning",
    Outcome.WRONG_PIN: "error",
    Outcome.LOCKED: "error",
}


@dataclass
class Ticket:
    record_id: int
    folio: str
    type: str
    employee_number: str | None
    name: str | None
    department: str | None
    visitor_name: str | None
    authorized_by_name: str | None
    shift_code: str
    shift_label: str
    service_date: date
    created_at: datetime
    company_title: str
    footer: str
    reprint: bool = False


@dataclass
class Result:
    outcome: Outcome
    message: str
    detail: str | None = None
    ticket: Ticket | None = None
    attempts_left: int | None = None
    locked_seconds: int | None = None
    tone: str = field(init=False)

    def __post_init__(self) -> None:
        self.tone = TONE[self.outcome]


def _denied(outcome: Outcome, detail: str) -> Result:
    return Result(outcome, "Acceso denegado", detail)


def _record_event(rec: MealRecord) -> dict[str, object]:
    return {
        "id": rec.id, "folio": rec.folio, "type": rec.type, "shift_code": rec.shift_code,
        "service_date": rec.service_date.isoformat(), "device_id": rec.device_id,
    }


async def build_ticket(db: AsyncSession, rec: MealRecord, *, reprint: bool = False) -> Ticket:
    """Datos del ticket a partir del registro guardado (sirve igual para registro y reimpresión)."""
    s = await settings_store.get_all(db)
    label = await db.scalar(select(Shift.label).where(Shift.code == rec.shift_code)) or rec.shift_code
    authorizer = (
        await db.scalar(select(Admin.full_name).where(Admin.id == rec.authorized_by))
        if rec.authorized_by is not None
        else None
    )
    return Ticket(
        record_id=rec.id, folio=rec.folio, type=rec.type,
        employee_number=rec.employee_number_snapshot, name=rec.name_snapshot,
        department=rec.department_snapshot, visitor_name=rec.visitor_name,
        authorized_by_name=authorizer, shift_code=rec.shift_code, shift_label=label,
        service_date=rec.service_date, created_at=rec.created_at,
        company_title=str(s["company_title"]), footer=str(s["ticket_footer"]), reprint=reprint,
    )


async def register_employee(db: AsyncSession, clock: Clock, device: Device | None, raw_number: str) -> Result:
    """Registra la comida de un empleado. Hace commit si tiene éxito."""
    try:
        number = normalize_employee_number(raw_number)
    except ValidationFailed:
        return _denied(Outcome.NOT_FOUND, "Empleado no registrado.")

    if number == str(await settings_store.get(db, "visitor_number")):
        return Result(Outcome.VISITOR_REQUIRED, "Registro de visitante")

    emp = await db.scalar(select(Employee).where(Employee.employee_number == number))
    if emp is None:
        return _denied(Outcome.NOT_FOUND, "Empleado no registrado.")
    if emp.status != "ACTIVE":
        return _denied(Outcome.INACTIVE, "Empleado inactivo.")

    now = clock.now()
    shift = resolve_shift(await load_shifts(db), now)
    if shift is None:
        return _denied(Outcome.OUT_OF_HOURS, "Fuera del horario permitido.")

    service_date = now.date()
    dup_detail = f"{emp.full_name} · {shift.label}"
    existing = await db.scalar(
        select(MealRecord.id).where(
            MealRecord.type == "EMPLOYEE",
            MealRecord.employee_id == emp.id,
            MealRecord.shift_code == shift.code,
            MealRecord.service_date == service_date,
        )
    )
    if existing is not None:
        return Result(Outcome.DUPLICATE, "Ya cuenta con un registro para este turno", dup_detail)

    try:
        rec = MealRecord(
            folio=await next_folio(db, service_date),
            type="EMPLOYEE",
            employee_id=emp.id,
            employee_number_snapshot=emp.employee_number,
            name_snapshot=emp.full_name,
            department_snapshot=emp.department,
            device_id=device.id if device else None,
            shift_code=shift.code,
            service_date=service_date,
            created_at=now,
        )
        db.add(rec)
        await db.flush()
        await publish(db, "record_created", _record_event(rec))
        ticket = await build_ticket(db, rec)
        await db.commit()
    except IntegrityError as exc:
        # Carrera: otro registro simultáneo del mismo empleado ganó; el índice único lo detuvo.
        await db.rollback()
        if UNIQUE_SHIFT_INDEX in str(exc.orig):
            return Result(Outcome.DUPLICATE, "Ya cuenta con un registro para este turno", dup_detail)
        raise

    return Result(Outcome.SUCCESS, "¡Buen provecho!", dup_detail, ticket=ticket)


async def _authorizing_admin(db: AsyncSession, pin: str) -> Admin | None:
    """El PIN del visitante es el PIN personal de cualquier ADMIN activo."""
    admins = await db.scalars(
        select(Admin).where(Admin.is_active.is_(True), Admin.role == "ADMIN", Admin.pin_hash.is_not(None))
    )
    for admin in admins:
        if await verify_secret(pin, admin.pin_hash):
            return admin
    return None


async def register_visitor(
    db: AsyncSession, clock: Clock, device: Device, pin: str, visitor_name: str | None
) -> Result:
    """Registra un visitante autorizado por PIN. Sin límite por turno; sí valida horario.
    Tras N fallos seguidos (por dispositivo) bloquea el flujo de visitante unos segundos."""
    cfg = get_settings()
    now = clock.now()

    # Bloquea la fila del dispositivo: dos intentos simultáneos no pierden la cuenta de fallos.
    # FOR NO KEY UPDATE (key_share=True) y no FOR UPDATE: este último choca con el FOR KEY SHARE
    # que toma la FK meal_records.device_id de un registro de empleado simultáneo, que a su vez
    # retiene el contador de folio → deadlock (lo detectó test_concurrencia_mixta).
    dev = await db.scalar(
        select(Device)
        .where(Device.id == device.id)
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )
    assert dev is not None

    if dev.visitor_locked_until and dev.visitor_locked_until > now:
        seconds = int((dev.visitor_locked_until - now).total_seconds() + 0.999)
        await db.rollback()
        return Result(Outcome.LOCKED, "Registro de visitantes bloqueado",
                      f"Intente de nuevo en {seconds} s.", locked_seconds=seconds)

    shift = resolve_shift(await load_shifts(db), now)
    if shift is None:
        await db.rollback()
        return _denied(Outcome.OUT_OF_HOURS, "Fuera del horario permitido.")

    admin = await _authorizing_admin(db, pin.strip())
    if admin is None:
        dev.visitor_failures += 1
        if dev.visitor_failures >= cfg.visitor_max_failures:
            dev.visitor_failures = 0
            dev.visitor_locked_until = now + timedelta(seconds=cfg.visitor_lock_seconds)
            await db.commit()
            return Result(Outcome.LOCKED, "Clave incorrecta",
                          f"Demasiados intentos. Espere {cfg.visitor_lock_seconds} s.",
                          locked_seconds=cfg.visitor_lock_seconds)
        left = cfg.visitor_max_failures - dev.visitor_failures
        await db.commit()
        return Result(Outcome.WRONG_PIN, "Clave incorrecta", f"Intentos restantes: {left}.", attempts_left=left)

    dev.visitor_failures = 0
    dev.visitor_locked_until = None
    name = " ".join((visitor_name or "").split())[:120] or None
    rec = MealRecord(
        folio=await next_folio(db, now.date()),
        type="VISITOR",
        visitor_name=name,
        authorized_by=admin.id,
        device_id=dev.id,
        shift_code=shift.code,
        service_date=now.date(),
        created_at=now,
    )
    db.add(rec)
    await db.flush()
    await publish(db, "record_created", _record_event(rec))
    ticket = await build_ticket(db, rec)
    await db.commit()
    return Result(Outcome.SUCCESS, "¡Buen provecho!", f"VISITANTE · {shift.label}", ticket=ticket)


async def mark_printed(db: AsyncSession, clock: Clock, device: Device, record_id: int) -> bool:
    rec = await db.get(MealRecord, record_id)
    if rec is None or rec.device_id != device.id:
        return False
    rec.printed = True
    rec.printed_at = clock.now()
    rec.print_error = None
    await publish(db, "record_printed", {"id": rec.id, "printed": True})
    await db.commit()
    return True


async def mark_print_failed(db: AsyncSession, device: Device, record_id: int, error: str) -> bool:
    """El registro ya quedó guardado; solo se anota que el ticket no salió (reimpresión desde la web)."""
    rec = await db.get(MealRecord, record_id)
    if rec is None or rec.device_id != device.id:
        return False
    rec.printed = False
    rec.print_error = error[:300] or "Error de impresión"
    await publish(db, "record_printed", {"id": rec.id, "printed": False, "error": rec.print_error})
    await db.commit()
    return True
