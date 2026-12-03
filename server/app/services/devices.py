from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.errors import NotFoundError, ValidationFailed
from app.events import publish
from app.models import Device
from app.services.passwords import new_token, token_hash

TOKEN_PREFIX = "cmd_"


async def create_device(db: AsyncSession, name: str, created_by: int | None) -> tuple[Device, str]:
    name = " ".join(name.split())
    if not name or len(name) > 80:
        raise ValidationFailed("Nombre de dispositivo inválido.", field="name")
    token = new_token(TOKEN_PREFIX)
    dev = Device(name=name, token_hash=token_hash(token), created_by=created_by, is_active=True)
    db.add(dev)
    await db.flush()
    return dev, token


async def authenticate(db: AsyncSession, token: str) -> Device | None:
    if not token.startswith(TOKEN_PREFIX):
        return None
    dev = await db.scalar(select(Device).where(Device.token_hash == token_hash(token)))
    return dev if dev is not None and dev.is_active else None


async def revoke(db: AsyncSession, clock: Clock, device_id: int) -> Device:
    dev = await db.get(Device, device_id)
    if dev is None:
        raise NotFoundError("Dispositivo no encontrado.")
    dev.is_active = False
    dev.revoked_at = clock.now()
    await db.flush()
    await publish(db, "device_revoked", {"device_id": dev.id})
    return dev


ONLINE_WINDOW = timedelta(seconds=30)


def is_online(dev: Device, now: datetime) -> bool:
    """La tablet manda heartbeat cada pocos segundos; 30 s sin él = desconectada."""
    return dev.is_active and dev.last_seen_at is not None and now - dev.last_seen_at <= ONLINE_WINDOW
