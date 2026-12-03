from datetime import datetime, time

import pytest

from app.errors import ValidationFailed
from app.services.shifts import ShiftWindow, next_shift, resolve_shift, validate_shifts

from .conftest import TZ

SHIFTS = [
    ShiftWindow("DESAYUNO", "Desayuno", time(6, 0), time(11, 0)),
    ShiftWindow("COMIDA", "Comida", time(12, 0), time(15, 0)),
    ShiftWindow("CENA", "Cena", time(19, 0), time(22, 30)),
]


def at(hh: int, mm: int, ss: int = 0) -> datetime:
    return datetime(2026, 9, 15, hh, mm, ss, tzinfo=TZ)


@pytest.mark.parametrize(
    ("hh", "mm", "expected"),
    [
        (5, 59, None),
        (6, 0, "DESAYUNO"),
        (10, 59, "DESAYUNO"),
        (11, 0, None),
        (11, 59, None),
        (12, 0, "COMIDA"),
        (14, 59, "COMIDA"),
        (15, 0, None),
        (19, 0, "CENA"),
        (22, 29, "CENA"),
        (22, 30, None),
        (0, 0, None),
    ],
)
def test_bordes_de_turno(hh: int, mm: int, expected: str | None) -> None:
    shift = resolve_shift(SHIFTS, at(hh, mm))
    assert (shift.code if shift else None) == expected


def test_ultimo_segundo_del_turno_sigue_dentro() -> None:
    shift = resolve_shift(SHIFTS, at(10, 59, 59))
    assert shift is not None and shift.code == "DESAYUNO"


def test_turno_deshabilitado_no_aplica() -> None:
    shifts = [ShiftWindow("DESAYUNO", "Desayuno", time(6), time(11), enabled=False), *SHIFTS[1:]]
    assert resolve_shift(shifts, at(8, 0)) is None


def test_proximo_turno() -> None:
    assert next_shift(SHIFTS, at(11, 30)).code == "COMIDA"  # type: ignore[union-attr]
    assert next_shift(SHIFTS, at(16, 0)).code == "CENA"  # type: ignore[union-attr]
    assert next_shift(SHIFTS, at(23, 0)).code == "DESAYUNO"  # type: ignore[union-attr]


def test_valida_traslapes_y_rangos() -> None:
    validate_shifts(SHIFTS)
    with pytest.raises(ValidationFailed):
        validate_shifts([SHIFTS[0], ShiftWindow("COMIDA", "Comida", time(10, 30), time(15))])
    with pytest.raises(ValidationFailed):
        validate_shifts([ShiftWindow("CENA", "Cena", time(22), time(1))])
