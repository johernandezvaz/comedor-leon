import asyncio
import sys

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def test_base_funciona_con_el_loop_por_defecto(db: AsyncSession) -> None:
    """asyncpg funciona con el ProactorEventLoop que uvicorn usa por defecto en Windows,
    así que cualquier lanzador (satélite, servicio) puede arrancar la app sin opciones especiales."""
    if sys.platform == "win32":
        assert isinstance(asyncio.get_running_loop(), asyncio.ProactorEventLoop)
    assert (await db.execute(text("SELECT 1"))).scalar() == 1


def test_avisos_de_arranque(tmp_path) -> None:  # type: ignore[no-untyped-def]
    from app.config import Settings
    from app.serve import startup_notes

    prod = Settings(env="production", port=4563, workers=2, static_dir=tmp_path)
    notes = startup_notes(prod, reload=False)
    assert "http://0.0.0.0:4563" in notes[0] and "2 worker(s)" in notes[0]
    assert any("pnpm build:admin" in n for n in notes)  # sin panel compilado
    assert not any("ENV no es" in n for n in notes)

    (tmp_path / "index.html").write_text("<!doctype html>")
    dev = Settings(env="development", port=4563, static_dir=tmp_path)
    assert any("ENV no es" in n for n in startup_notes(dev, reload=False))
    assert len(startup_notes(dev, reload=True)) == 1  # en desarrollo no molesta
