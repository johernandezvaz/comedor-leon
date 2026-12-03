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
