from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from app.deps import DB, AdminOnly, ClockDep, client_ip
from app.schemas import BackupCheckOut, SettingsIn, SettingsOut, ShiftOut, ShiftsIn
from app.services import backup, settings_store, shifts
from app.services.audit import audit

router = APIRouter(tags=["settings"])


async def _current(db: DB) -> SettingsOut:
    values = await settings_store.get_all(db)
    rows = await shifts.load_shifts(db)
    return SettingsOut(
        visitor_number=str(values["visitor_number"]),
        company_title=str(values["company_title"]),
        ticket_footer=str(values["ticket_footer"]),
        shifts=[ShiftOut(code=s.code, label=s.label, start_time=s.start, end_time=s.end,  # type: ignore[arg-type]
                         enabled=s.enabled) for s in rows],
    )


@router.get("/api/settings", response_model=SettingsOut)
async def get_settings(_: AdminOnly, db: DB) -> SettingsOut:
    return await _current(db)


@router.put("/api/settings", response_model=SettingsOut, responses={422: {}})
async def put_settings(body: SettingsIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> SettingsOut:
    before = await settings_store.get_all(db)
    changes = {k: v for k, v in body.model_dump().items() if str(before.get(k)) != v}
    after = await settings_store.update(db, changes)
    if changes:
        audit(db, clock, action="update", entity="settings", admin_id=ctx.admin.id,
              details={k: {"before": before[k], "after": after[k]} for k in changes}, ip=client_ip(request))
    await db.commit()
    return await _current(db)


@router.put("/api/settings/shifts", response_model=SettingsOut, responses={422: {}})
async def put_shifts(body: ShiftsIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> SettingsOut:
    windows = [shifts.ShiftWindow(s.code, s.code, s.start_time, s.end_time, s.enabled) for s in body.shifts]
    result = await shifts.update_shifts(db, windows)
    audit(db, clock, action="update", entity="shifts", admin_id=ctx.admin.id,
          details={s.code: {"start": s.start.strftime("%H:%M"), "end": s.end.strftime("%H:%M"),
                            "enabled": s.enabled} for s in result},
          ip=client_ip(request))
    await db.commit()
    return await _current(db)


@router.get("/api/backup/check", response_model=BackupCheckOut)
async def backup_check(_: AdminOnly, request: Request) -> BackupCheckOut:
    try:
        ver = await run_in_threadpool(backup.version, request.app.state.settings.pg_dump_path)
    except backup.BackupError as exc:
        return BackupCheckOut(ok=False, version=None, message=exc.message)
    return BackupCheckOut(ok=True, version=ver, message=None)


@router.get("/api/backup", response_class=FileResponse,
            responses={200: {"content": {"application/octet-stream": {}}}, 500: {}})
async def download_backup(ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> FileResponse:
    """Respaldo completo con pg_dump -Fc. Se restaura con pg_restore (ver MANUAL.md)."""
    cfg = request.app.state.settings
    url = request.app.state.engine.url.render_as_string(hide_password=False)
    path: Path = await run_in_threadpool(backup.dump, cfg.pg_dump_path, url)
    name = backup.filename(clock.now())
    audit(db, clock, action="backup", entity="database", admin_id=ctx.admin.id,
          details={"file": name, "bytes": path.stat().st_size}, ip=client_ip(request))
    await db.commit()
    return FileResponse(path, media_type="application/octet-stream", filename=name,
                        background=BackgroundTask(path.unlink, missing_ok=True))
