from datetime import datetime, timedelta

from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import FixedClock
from app.models import Admin, MealRecord

from .conftest import JEFE, Kiosk, new_kiosk


async def test_pin_correcto_registra_y_guarda_quien_autorizo(kiosk: Kiosk, db: AsyncSession) -> None:
    r = await kiosk.visitor(JEFE["pin"], "Proveedor ACME")
    assert r["outcome"] == "SUCCESS"
    t = r["ticket"]
    assert t["type"] == "VISITOR"
    assert t["employee_number"] is None
    assert (t["visitor_name"], t["authorized_by_name"]) == ("Proveedor ACME", "Jefe de Servicios")

    jefe = await db.scalar(select(Admin).where(Admin.username == "jefe"))
    rec = await db.scalar(select(MealRecord))
    assert jefe is not None and rec is not None
    assert rec.authorized_by == jefe.id
    assert rec.device_id == kiosk.device_id


async def test_pin_del_admin_inicial_tambien_autoriza(kiosk: Kiosk, db: AsyncSession) -> None:
    r = await kiosk.visitor("1234")
    assert r["outcome"] == "SUCCESS"
    assert r["ticket"]["authorized_by_name"] == "Administrador"


async def test_pin_incorrecto(kiosk: Kiosk) -> None:
    r = await kiosk.visitor("0000")
    assert r["outcome"] == "WRONG_PIN"
    assert r["message"] == "Clave incorrecta"
    assert r["attempts_left"] == 4


async def test_varios_visitantes_en_el_mismo_turno(kiosk: Kiosk) -> None:
    folios = [(await kiosk.visitor(JEFE["pin"]))["ticket"]["folio"] for _ in range(3)]
    assert folios == ["202609150001", "202609150002", "202609150003"]


async def test_visitante_fuera_de_horario(kiosk: Kiosk, clock: FixedClock) -> None:
    clock.set(datetime(2026, 9, 15, 16, 0))
    assert (await kiosk.visitor(JEFE["pin"]))["outcome"] == "OUT_OF_HOURS"


async def test_bloqueo_tras_cinco_fallos(app: FastAPI, client, kiosk: Kiosk, clock: FixedClock) -> None:  # type: ignore[no-untyped-def]
    for expected_left in (4, 3, 2, 1):
        assert (await kiosk.visitor("0000"))["attempts_left"] == expected_left
    fifth = await kiosk.visitor("0000")
    assert fifth["outcome"] == "LOCKED"
    assert fifth["locked_seconds"] == 60

    # Bloqueado: ni el PIN correcto pasa.
    clock.set(clock.now() + timedelta(seconds=30))
    blocked = await kiosk.visitor(JEFE["pin"])
    assert blocked["outcome"] == "LOCKED"
    assert blocked["locked_seconds"] == 30

    # El bloqueo es por dispositivo: otra tablet sí puede.
    other = await new_kiosk(app, client, "Tablet 2")
    assert (await other.visitor(JEFE["pin"]))["outcome"] == "SUCCESS"

    # El estado del kiosko informa el bloqueo.
    st = (await client.get("/api/kiosk/state", headers=kiosk.headers)).json()
    assert st["visitor_locked_seconds"] == 30

    clock.set(clock.now() + timedelta(seconds=31))
    assert (await kiosk.visitor(JEFE["pin"]))["outcome"] == "SUCCESS"
    # Tras el bloqueo, el contador empieza de nuevo.
    assert (await kiosk.visitor("0000"))["attempts_left"] == 4


async def test_un_acierto_reinicia_el_contador(kiosk: Kiosk) -> None:
    await kiosk.visitor("0000")
    await kiosk.visitor("0000")
    await kiosk.visitor(JEFE["pin"])
    assert (await kiosk.visitor("0000"))["attempts_left"] == 4


async def test_admin_inactivo_no_autoriza(kiosk: Kiosk, db: AsyncSession) -> None:
    jefe = await db.scalar(select(Admin).where(Admin.username == "jefe"))
    assert jefe is not None
    jefe.is_active = False
    await db.commit()
    assert (await kiosk.visitor(JEFE["pin"]))["outcome"] == "WRONG_PIN"
