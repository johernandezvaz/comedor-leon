from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import MealRecord

from .conftest import Kiosk, add_employee, new_kiosk


async def _record(db: AsyncSession) -> MealRecord:
    db.expire_all()
    rec = await db.scalar(select(MealRecord))
    assert rec is not None
    return rec


async def test_registro_queda_guardado_aunque_falle_la_impresion(
    app: FastAPI, client: AsyncClient, kiosk: Kiosk, db: AsyncSession
) -> None:
    await add_employee(app, "1001")
    r = await kiosk.register("1001")
    assert r["outcome"] == "SUCCESS"
    rid = r["ticket"]["record_id"]

    resp = await client.post(f"/api/kiosk/records/{rid}/print-failed", json={"error": "Sin papel"},
                             headers=kiosk.headers)
    assert resp.status_code == 200
    rec = await _record(db)
    assert (rec.printed, rec.print_error) == (False, "Sin papel")

    # Y no se puede volver a registrar en el turno: el registro sí cuenta.
    assert (await kiosk.register("1001"))["outcome"] == "DUPLICATE"


async def test_confirmar_impresion(app: FastAPI, client: AsyncClient, kiosk: Kiosk, db: AsyncSession) -> None:
    await add_employee(app, "1001")
    rid = (await kiosk.register("1001"))["ticket"]["record_id"]
    assert (await _record(db)).printed is False
    resp = await client.post(f"/api/kiosk/records/{rid}/printed", headers=kiosk.headers)
    assert resp.status_code == 200
    rec = await _record(db)
    assert rec.printed is True and rec.printed_at is not None


async def test_otra_tablet_no_puede_confirmar(app: FastAPI, client: AsyncClient, kiosk: Kiosk) -> None:
    await add_employee(app, "1001")
    rid = (await kiosk.register("1001"))["ticket"]["record_id"]
    other = await new_kiosk(app, client, "Tablet 2")
    resp = await client.post(f"/api/kiosk/records/{rid}/printed", headers=other.headers)
    assert resp.status_code == 404
