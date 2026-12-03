from fastapi import APIRouter, Request
from sqlalchemy import select

from app.deps import DB, AdminOnly, ClockDep, client_ip
from app.models import Admin
from app.schemas import AdminCreateIn, AdminOut, AdminUpdateIn, PasswordResetIn, PinResetIn
from app.services import admins as service
from app.services.audit import audit

router = APIRouter(prefix="/api/admins", tags=["admins"])


def _out(a: Admin) -> AdminOut:
    return AdminOut(id=a.id, username=a.username, full_name=a.full_name, role=a.role,  # type: ignore[arg-type]
                    is_active=a.is_active, must_change_credentials=a.must_change_credentials,
                    has_pin=a.pin_hash is not None, created_at=a.created_at, last_login_at=a.last_login_at)


@router.get("", response_model=list[AdminOut])
async def list_admins(_: AdminOnly, db: DB) -> list[AdminOut]:
    rows = await db.scalars(select(Admin).order_by(Admin.is_active.desc(), Admin.full_name, Admin.id))
    return [_out(a) for a in rows]


@router.post("", response_model=AdminOut, status_code=201, responses={422: {}})
async def create(body: AdminCreateIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> AdminOut:
    admin = await service.create_admin(db, username=body.username, full_name=body.full_name, role=body.role,
                                       password=body.password, pin=body.pin if body.role == "ADMIN" else None)
    admin.created_at = clock.now()
    audit(db, clock, action="create", entity="admin", entity_id=admin.id, admin_id=ctx.admin.id,
          details={"username": admin.username, "role": admin.role}, ip=client_ip(request))
    await db.commit()
    return _out(admin)


@router.put("/{admin_id}", response_model=AdminOut, responses={404: {}, 409: {}, 422: {}})
async def update(admin_id: int, body: AdminUpdateIn, ctx: AdminOnly, request: Request, db: DB,
                 clock: ClockDep) -> AdminOut:
    admin = await service.update_admin(db, ctx.admin, admin_id, full_name=body.full_name, role=body.role,
                                       pin=body.pin)
    audit(db, clock, action="update", entity="admin", entity_id=admin.id, admin_id=ctx.admin.id,
          details={"full_name": admin.full_name, "role": admin.role, "pin_changed": bool(body.pin)},
          ip=client_ip(request))
    await db.commit()
    return _out(admin)


@router.post("/{admin_id}/reset-password", response_model=AdminOut, responses={404: {}, 409: {}, 422: {}})
async def reset_password(admin_id: int, body: PasswordResetIn, ctx: AdminOnly, request: Request, db: DB,
                         clock: ClockDep) -> AdminOut:
    admin = await service.reset_password(db, ctx.admin, admin_id, body.password, clock.now())
    audit(db, clock, action="reset_password", entity="admin", entity_id=admin.id, admin_id=ctx.admin.id,
          ip=client_ip(request))
    await db.commit()
    return _out(admin)


@router.post("/{admin_id}/reset-pin", response_model=AdminOut, responses={404: {}, 422: {}})
async def reset_pin(admin_id: int, body: PinResetIn, ctx: AdminOnly, request: Request, db: DB,
                    clock: ClockDep) -> AdminOut:
    admin = await service.reset_pin(db, admin_id, body.pin)
    audit(db, clock, action="reset_pin", entity="admin", entity_id=admin.id, admin_id=ctx.admin.id,
          ip=client_ip(request))
    await db.commit()
    return _out(admin)


async def _set_active(admin_id: int, active: bool, ctx: AdminOnly, request: Request, db: DB,
                      clock: ClockDep) -> AdminOut:
    admin = await service.set_active(db, ctx.admin, admin_id, active)
    if not active:
        await service.revoke_sessions(db, admin.id, clock.now())
    audit(db, clock, action="activate" if active else "deactivate", entity="admin", entity_id=admin.id,
          admin_id=ctx.admin.id, details={"username": admin.username}, ip=client_ip(request))
    await db.commit()
    return _out(admin)


@router.post("/{admin_id}/deactivate", response_model=AdminOut, responses={404: {}, 409: {}})
async def deactivate(admin_id: int, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> AdminOut:
    return await _set_active(admin_id, False, ctx, request, db, clock)


@router.post("/{admin_id}/activate", response_model=AdminOut, responses={404: {}})
async def activate(admin_id: int, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> AdminOut:
    return await _set_active(admin_id, True, ctx, request, db, clock)
