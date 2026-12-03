from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.models import AuditLog


def audit(
    db: AsyncSession,
    clock: Clock,
    *,
    action: str,
    entity: str,
    entity_id: object | None = None,
    admin_id: int | None = None,
    device_id: int | None = None,
    details: dict[str, Any] | None = None,
    ip: str | None = None,
) -> None:
    """Agrega una entrada de bitácora a la transacción en curso (se guarda con el commit)."""
    db.add(
        AuditLog(
            admin_id=admin_id,
            device_id=device_id,
            action=action,
            entity=entity,
            entity_id=None if entity_id is None else str(entity_id),
            details=details,
            ip=ip,
            created_at=clock.now(),
        )
    )
