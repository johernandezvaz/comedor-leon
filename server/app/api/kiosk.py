"""API de la tablet (token Bearer del dispositivo)."""

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.deps import DB, ClockDep, KioskDevice, client_ip
from app.models import Device
from app.schemas import (
    HeartbeatIn,
    KioskStateOut,
    LoginIn,
    OkOut,
    PrintFailedIn,
    PrintResultIn,
    RegisterIn,
    RegistrationOut,
    ShiftOut,
    TicketOut,
    VisitorIn,
)
from app.services import auth as auth_service
from app.services import print_jobs, registration, settings_store
from app.services.shifts import ShiftWindow, load_shifts, next_shift, resolve_shift

router = APIRouter(prefix="/api/kiosk", tags=["kiosk"])


def _shift_out(s: ShiftWindow | None) -> ShiftOut | None:
    if s is None:
        return None
    return ShiftOut(code=s.code, label=s.label, start_time=s.start, end_time=s.end, enabled=s.enabled)  # type: ignore[arg-type]


async def _state(db: AsyncSession, clock: Clock, dev: Device) -> KioskStateOut:
    now = clock.now()
    shifts = await load_shifts(db)
    locked = 0
    if dev.visitor_locked_until and dev.visitor_locked_until > now:
        locked = int((dev.visitor_locked_until - now).total_seconds() + 0.999)
    return KioskStateOut(
        device_id=dev.id,
        device_name=dev.name,
        server_time=now,
        time_zone=str(clock.tz),
        company_title=str(await settings_store.get(db, "company_title")),
        shifts=[s for s in (_shift_out(x) for x in shifts) if s is not None],
        active_shift=_shift_out(resolve_shift(shifts, now)),
        next_shift=_shift_out(next_shift(shifts, now)),
        visitor_locked_seconds=locked,
    )


@router.get("/state", response_model=KioskStateOut)
async def state(dev: KioskDevice, db: DB, clock: ClockDep) -> KioskStateOut:
    return await _state(db, clock, dev)


@router.post("/heartbeat", response_model=KioskStateOut)
async def heartbeat(body: HeartbeatIn, dev: KioskDevice, db: DB, clock: ClockDep) -> KioskStateOut:
    dev.printer_status = body.printer_status
    dev.printer_detail = body.printer_detail
    dev.app_version = body.app_version
    dev.last_seen_at = clock.now()
    await db.commit()
    return await _state(db, clock, dev)


@router.post("/register", response_model=RegistrationOut)
async def register(body: RegisterIn, dev: KioskDevice, db: DB, clock: ClockDep) -> RegistrationOut:
    result = await registration.register_employee(db, clock, dev, body.employee_number)
    return RegistrationOut.model_validate(result)


@router.post("/visitor", response_model=RegistrationOut)
async def visitor(body: VisitorIn, dev: KioskDevice, db: DB, clock: ClockDep) -> RegistrationOut:
    result = await registration.register_visitor(db, clock, dev, body.pin, body.visitor_name)
    return RegistrationOut.model_validate(result)


@router.post("/records/{record_id}/printed", response_model=OkOut, responses={404: {}})
async def printed(record_id: int, dev: KioskDevice, db: DB, clock: ClockDep) -> OkOut:
    if not await registration.mark_printed(db, clock, dev, record_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Registro no encontrado.")
    return OkOut()


@router.post("/records/{record_id}/print-failed", response_model=OkOut, responses={404: {}})
async def print_failed(record_id: int, body: PrintFailedIn, dev: KioskDevice, db: DB) -> OkOut:
    if not await registration.mark_print_failed(db, dev, record_id, body.error):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Registro no encontrado.")
    return OkOut()


@router.post("/setup/verify-admin", response_model=OkOut, responses={401: {}, 429: {}})
async def verify_admin(body: LoginIn, request: Request, db: DB, clock: ClockDep) -> OkOut:
    """Abre la configuración protegida de la tablet. No crea sesión. Misma limitación que el login."""
    ip = client_ip(request)
    if await auth_service.is_rate_limited(db, clock, ip):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Demasiados intentos. Espere un minuto.")
    admin = await auth_service.check_credentials(db, body.username, body.password)
    ok = admin is not None and admin.role == "ADMIN"
    await auth_service.record_attempt(db, clock, ip, body.username, ok)
    await db.commit()
    if not ok:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenciales de administrador incorrectas.")
    return OkOut()


@router.get("/print-jobs/{job_id}", response_model=TicketOut, responses={404: {}})
async def take_print_job(job_id: int, dev: KioskDevice, db: DB, clock: ClockDep) -> TicketOut:
    """Datos del ticket a reimprimir (el trabajo pasa a SENT)."""
    return TicketOut.model_validate(await print_jobs.take_job(db, clock, job_id, dev))


@router.post("/print-jobs/{job_id}/result", response_model=OkOut, responses={404: {}})
async def print_job_result(job_id: int, body: PrintResultIn, dev: KioskDevice, db: DB, clock: ClockDep) -> OkOut:
    await print_jobs.finish_job(db, clock, job_id, dev, body.ok, body.error)
    return OkOut()
