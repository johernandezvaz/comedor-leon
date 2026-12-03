"""Reimpresión de tickets: la web crea un print_job, el servidor lo empuja a la tablet por SSE,
la tablet lo pide, imprime y confirma. La web ve PENDING → SENT → PRINTED / ERROR."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.errors import BusinessError, NotFoundError
from app.events import publish
from app.models import Device, MealRecord, PrintJob
from app.services.registration import Ticket, build_ticket


def _event(job: PrintJob) -> dict[str, object]:
    return {"id": job.id, "record_id": job.record_id, "device_id": job.device_id,
            "status": job.status, "error": job.error}


async def _target_device(db: AsyncSession, rec: MealRecord, device_id: int | None) -> Device:
    if device_id is not None:
        dev = await db.get(Device, device_id)
        if dev is None or not dev.is_active:
            raise BusinessError("La tablet elegida no existe o está revocada.", field="device_id")
        return dev
    if rec.device_id is not None:
        dev = await db.get(Device, rec.device_id)
        if dev is not None and dev.is_active:
            return dev
    # Si la tablet original ya no está, la activa vista más recientemente.
    dev = await db.scalar(
        select(Device).where(Device.is_active.is_(True)).order_by(Device.last_seen_at.desc().nulls_last()).limit(1)
    )
    if dev is None:
        raise BusinessError("No hay ninguna tablet activa para reimprimir.")
    return dev


async def request_reprint(
    db: AsyncSession, clock: Clock, record_id: int, requested_by: int, device_id: int | None
) -> PrintJob:
    rec = await db.get(MealRecord, record_id)
    if rec is None:
        raise NotFoundError("Registro no encontrado.")
    dev = await _target_device(db, rec, device_id)
    now = clock.now()
    job = PrintJob(record_id=rec.id, device_id=dev.id, requested_by=requested_by, status="PENDING",
                   created_at=now, updated_at=now)
    db.add(job)
    await db.flush()
    await publish(db, "print_job_created", _event(job))
    return job


async def pending_for_device(db: AsyncSession, device_id: int) -> list[int]:
    """Trabajos que la tablet no ha confirmado (se reenvían al reconectar el SSE)."""
    rows = await db.scalars(
        select(PrintJob.id)
        .where(PrintJob.device_id == device_id, PrintJob.status.in_(("PENDING", "SENT")))
        .order_by(PrintJob.id)
    )
    return list(rows)


async def _job_for_device(db: AsyncSession, job_id: int, device: Device) -> PrintJob:
    job = await db.get(PrintJob, job_id)
    if job is None or job.device_id != device.id:
        raise NotFoundError("Trabajo de impresión no encontrado.")
    return job


async def take_job(db: AsyncSession, clock: Clock, job_id: int, device: Device) -> Ticket:
    """La tablet pide los datos del ticket; el trabajo pasa a SENT."""
    job = await _job_for_device(db, job_id, device)
    rec = await db.get(MealRecord, job.record_id)
    assert rec is not None
    if job.status == "PENDING":
        job.status = "SENT"
        job.updated_at = clock.now()
        await publish(db, "print_job_updated", _event(job))
    ticket = await build_ticket(db, rec, reprint=True)
    await db.commit()
    return ticket


async def finish_job(db: AsyncSession, clock: Clock, job_id: int, device: Device, ok: bool, error: str | None) -> PrintJob:
    job = await _job_for_device(db, job_id, device)
    now = clock.now()
    job.status = "PRINTED" if ok else "ERROR"
    job.error = None if ok else (error or "Error de impresión")[:300]
    job.updated_at = now
    if ok:
        rec = await db.get(MealRecord, job.record_id)
        assert rec is not None
        rec.printed, rec.printed_at, rec.print_error = True, now, None
        await publish(db, "record_printed", {"id": rec.id, "printed": True})
    await publish(db, "print_job_updated", _event(job))
    await db.commit()
    return job
