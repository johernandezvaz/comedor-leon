"""Aplicación FastAPI: API + build estático de la administración."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api import auth, devices, employees, events, health, kiosk, records, reports
from app.clock import Clock, system_clock
from app.config import Settings, get_settings
from app.docs import mount_docs
from app.db import make_engine, make_sessionmaker
from app.errors import BusinessError
from app.events import EventBus
from app.security import SecurityHeadersMiddleware
from app.spa import mount_spa


def create_app(settings: Settings | None = None, clock: Clock | None = None, database_url: str | None = None) -> FastAPI:
    settings = settings or get_settings()
    engine = make_engine(settings, database_url)
    bus = EventBus(database_url or settings.database_url)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await bus.stop()
        await engine.dispose()

    app = FastAPI(
        title="Comedor API",
        version="0.1.0",
        docs_url=None,  # /api/docs propio (app/docs.py): Swagger UI local, sin CDN
        redoc_url=None,
        openapi_url="/api/openapi.json" if settings.is_dev else None,
        lifespan=lifespan,
        # Sin telemetría: FastAPI trae instrumentación OpenTelemetry nativa; se apaga del todo
        # para que ni FASTAPI_OTEL_AUTO_CONFIGURE ni un proveedor global la enciendan.
        telemetry={"tracing": False, "metrics": False, "logs": False, "operation_spans": False,
                   "auto_configure": False},
    )
    app.state.settings = settings
    app.state.clock = clock or system_clock()
    app.state.engine = engine
    app.state.sessionmaker = make_sessionmaker(engine)
    app.state.bus = bus

    @app.exception_handler(BusinessError)
    async def business_error(_: Request, exc: BusinessError) -> JSONResponse:
        return JSONResponse({"detail": exc.message, "field": exc.field}, status_code=exc.status_code)

    app.add_middleware(SecurityHeadersMiddleware)
    for module in (health, auth, kiosk, devices, employees, records, reports, events):
        app.include_router(module.router)

    if settings.is_dev:
        mount_docs(app)

    # Debe ir al final: captura todo lo que no es API.
    mount_spa(app, settings.static_dir)
    return app


app = create_app()
