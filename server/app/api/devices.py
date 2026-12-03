from fastapi import APIRouter, Request
from sqlalchemy import select

from app.deps import DB, AdminOnly, ClockDep, client_ip
from app.models import Device
from app.schemas import DeviceCreatedOut, DeviceIn, DeviceOut
from app.services import devices as device_service
from app.services.audit import audit
from app.services.devices import is_online

router = APIRouter(prefix="/api/devices", tags=["devices"])


@router.get("", response_model=list[DeviceOut])
async def list_devices(_: AdminOnly, db: DB, clock: ClockDep) -> list[DeviceOut]:
    rows = await db.scalars(select(Device).order_by(Device.is_active.desc(), Device.name))
    now = clock.now()
    return [DeviceOut.model_validate(d).model_copy(update={"online": is_online(d, now)}) for d in rows]


@router.post("", response_model=DeviceCreatedOut, status_code=201)
async def create_device(body: DeviceIn, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> DeviceCreatedOut:
    dev, token = await device_service.create_device(db, body.name, ctx.admin.id)
    audit(db, clock, action="create", entity="device", entity_id=dev.id, admin_id=ctx.admin.id,
          details={"name": dev.name}, ip=client_ip(request))
    await db.commit()
    await db.refresh(dev)
    return DeviceCreatedOut(device=DeviceOut.model_validate(dev), token=token)


@router.post("/{device_id}/revoke", response_model=DeviceOut, responses={404: {}})
async def revoke_device(device_id: int, ctx: AdminOnly, request: Request, db: DB, clock: ClockDep) -> DeviceOut:
    dev = await device_service.revoke(db, clock, device_id)
    audit(db, clock, action="revoke", entity="device", entity_id=dev.id, admin_id=ctx.admin.id,
          ip=client_ip(request))
    await db.commit()
    return DeviceOut.model_validate(dev)
