import asyncio

from uvicorn.config import Config

from app.serve import selector_loop


def test_uvicorn_usa_selector_event_loop() -> None:
    """psycopg async no funciona con ProactorEventLoop (default de uvicorn en Windows con 1 worker)."""
    factory = Config("app.main:app", loop="app.serve:selector_loop").get_loop_factory()
    assert factory is selector_loop
    loop = factory()
    try:
        assert isinstance(loop, asyncio.SelectorEventLoop)
    finally:
        loop.close()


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
