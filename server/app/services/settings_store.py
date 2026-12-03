"""Ajustes globales en la tabla settings (clave → JSON)."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import ValidationFailed
from app.events import publish
from app.models import Employee, Setting
from app.services.employees import normalize_employee_number

DEFAULTS: dict[str, Any] = {
    "visitor_number": "9999",
    "company_title": "COMEDOR DEMO",
    "ticket_footer": "¡Buen provecho!",
}


async def get_all(db: AsyncSession) -> dict[str, Any]:
    rows = (await db.execute(select(Setting))).scalars().all()
    values = dict(DEFAULTS)
    values.update({r.key: r.value for r in rows if r.key in DEFAULTS})
    return values


async def get(db: AsyncSession, key: str) -> Any:
    return (await get_all(db))[key]


async def update(db: AsyncSession, changes: dict[str, Any]) -> dict[str, Any]:
    """Valida y guarda cambios. El número de visitante no puede ser de un empleado."""
    clean: dict[str, Any] = {}
    for key, value in changes.items():
        if key not in DEFAULTS:
            raise ValidationFailed(f"Ajuste desconocido: {key}", field=key)
        if key == "visitor_number":
            number = normalize_employee_number(str(value))
            exists = await db.scalar(select(Employee.id).where(Employee.employee_number == number))
            if exists is not None:
                raise ValidationFailed(
                    "El número de visitante coincide con un empleado registrado.", field=key
                )
            value = number
        elif isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValidationFailed("El valor no puede quedar vacío.", field=key)
            if len(value) > 60:
                raise ValidationFailed("Máximo 60 caracteres.", field=key)
        clean[key] = value

    for key, value in clean.items():
        stmt = insert(Setting).values(key=key, value=value)
        await db.execute(stmt.on_conflict_do_update(index_elements=[Setting.key], set_={"value": value}))
    if clean:
        await publish(db, "settings_changed", {"keys": sorted(clean)})
    return await get_all(db)


async def ensure_defaults(db: AsyncSession) -> None:
    for key, value in DEFAULTS.items():
        await db.execute(insert(Setting).values(key=key, value=value).on_conflict_do_nothing())
