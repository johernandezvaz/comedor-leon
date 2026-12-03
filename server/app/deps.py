"""Dependencias de autenticación: sesión web (cookie) y dispositivo del kiosko (Bearer)."""

from dataclasses import dataclass
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock, get_clock
from app.db import get_db
from app.models import Admin, AdminSession, Device
from app.services import auth as auth_service
from app.services import devices as device_service

DB = Annotated[AsyncSession, Depends(get_db)]
ClockDep = Annotated[Clock, Depends(get_clock)]

MUST_CHANGE = "MUST_CHANGE_CREDENTIALS"


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "desconocida"


@dataclass
class AuthContext:
    admin: Admin
    session: AdminSession
    token: str


async def get_auth(request: Request, db: DB, clock: ClockDep) -> AuthContext:
    token = request.cookies.get(auth_service.COOKIE_NAME)
    sess = await auth_service.resolve_session(db, clock, token) if token else None
    if sess is None or token is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sesión expirada o inválida.")
    return AuthContext(admin=sess.admin, session=sess, token=token)


def require(*roles: str, allow_must_change: bool = False):  # type: ignore[no-untyped-def]
    async def dep(ctx: Annotated[AuthContext, Depends(get_auth)]) -> AuthContext:
        if ctx.admin.must_change_credentials and not allow_must_change:
            raise HTTPException(status.HTTP_403_FORBIDDEN, MUST_CHANGE)
        if roles and ctx.admin.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "No tiene permiso para esta acción.")
        return ctx

    return dep


AnyUser = Annotated[AuthContext, Depends(require(allow_must_change=True))]
Viewer = Annotated[AuthContext, Depends(require("ADMIN", "VIEWER"))]
AdminOnly = Annotated[AuthContext, Depends(require("ADMIN"))]

LAST_SEEN_EVERY = timedelta(seconds=10)


async def get_device(request: Request, db: DB, clock: ClockDep) -> Device:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    dev = await device_service.authenticate(db, token.strip()) if scheme.lower() == "bearer" else None
    if dev is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Dispositivo no autorizado.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    now = clock.now()
    if dev.last_seen_at is None or now - dev.last_seen_at >= LAST_SEEN_EVERY:
        dev.last_seen_at = now
        await db.commit()
    return dev


KioskDevice = Annotated[Device, Depends(get_device)]
