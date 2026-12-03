from fastapi import APIRouter, HTTPException, Request, status

from app.deps import DB, AdminOnly, ClockDep, Viewer, client_ip
from app.models import PrintJob
from app.schemas import PrintJobOut, ReprintIn
from app.services import print_jobs
from app.services.audit import audit

router = APIRouter(tags=["records"])


@router.post("/api/records/{record_id}/reprint", response_model=PrintJobOut, status_code=201,
             responses={404: {}, 409: {}})
async def reprint(record_id: int, body: ReprintIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> PrintJobOut:
    job = await print_jobs.request_reprint(db, clock, record_id, ctx.admin.id, body.device_id)
    audit(db, clock, action="reprint", entity="meal_record", entity_id=record_id, admin_id=ctx.admin.id,
          details={"print_job_id": job.id, "device_id": job.device_id}, ip=client_ip(request))
    await db.commit()
    return PrintJobOut.model_validate(job)


@router.get("/api/print-jobs/{job_id}", response_model=PrintJobOut, responses={404: {}})
async def get_print_job(job_id: int, _: Viewer, db: DB) -> PrintJobOut:
    job = await db.get(PrintJob, job_id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trabajo de impresión no encontrado.")
    return PrintJobOut.model_validate(job)
