"""Turnos: determinación por hora local del servidor. Inicio inclusivo, fin exclusivo."""

from dataclasses import dataclass
from datetime import datetime, time

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import ValidationFailed
from app.models import Shift

DEFAULT_SHIFTS = [
    ("DESAYUNO", "Desayuno", time(6, 0), time(11, 0), 1),
    ("COMIDA", "Comida", time(12, 0), time(15, 0), 2),
    ("CENA", "Cena", time(19, 0), time(22, 30), 3),
]


@dataclass(frozen=True)
class ShiftWindow:
    code: str
    label: str
    start: time
    end: time
    enabled: bool = True

    def contains(self, t: time) -> bool:
        return self.enabled and self.start <= t < self.end


def to_window(s: Shift) -> ShiftWindow:
    return ShiftWindow(s.code, s.label, s.start_time, s.end_time, s.enabled)


async def load_shifts(db: AsyncSession) -> list[ShiftWindow]:
    rows = await db.scalars(select(Shift).order_by(Shift.sort_order, Shift.start_time))
    return [to_window(s) for s in rows]


def resolve_shift(shifts: list[ShiftWindow], now: datetime) -> ShiftWindow | None:
    """Turno activo para la hora local `now` (ya en zona de la planta)."""
    t = now.time().replace(tzinfo=None)
    return next((s for s in shifts if s.contains(t)), None)


def next_shift(shifts: list[ShiftWindow], now: datetime) -> ShiftWindow | None:
    """Próximo turno que empieza después de `now` (o el primero de mañana)."""
    t = now.time().replace(tzinfo=None)
    enabled = sorted((s for s in shifts if s.enabled), key=lambda s: s.start)
    return next((s for s in enabled if s.start > t), enabled[0] if enabled else None)


def validate_shifts(shifts: list[ShiftWindow]) -> None:
    """Sin cruces de medianoche ni traslapes entre turnos habilitados."""
    for s in shifts:
        if not s.start < s.end:
            raise ValidationFailed(f"{s.label}: la hora de inicio debe ser menor que la de fin.", field=s.code)
    active = sorted((s for s in shifts if s.enabled), key=lambda s: s.start)
    for a, b in zip(active, active[1:]):
        if b.start < a.end:
            raise ValidationFailed(f"{a.label} y {b.label} se traslapan.", field=b.code)
