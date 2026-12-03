"""Sesiones web en servidor + rate limit del login en BD."""

from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clock import Clock
from app.config import get_settings
from app.models import Admin, AdminSession, LoginAttempt
from app.services.admins import get_by_username
from app.services.passwords import new_token, token_hash, verify_secret

COOKIE_NAME = "comedor_session"
ABSOLUTE_LIFETIME = timedelta(hours=12)
ACTIVITY_WRITE_EVERY = timedelta(seconds=30)


async def is_rate_limited(db: AsyncSession, clock: Clock, ip: str) -> bool:
    since = clock.now() - timedelta(minutes=1)
    count = await db.scalar(
        select(func.count()).where(LoginAttempt.ip == ip, LoginAttempt.created_at > since)
    )
    return (count or 0) >= get_settings().login_rate_limit_per_minute


async def record_attempt(db: AsyncSession, clock: Clock, ip: str, username: str | None, success: bool) -> None:
    now = clock.now()
    db.add(LoginAttempt(ip=ip, username=(username or "")[:50] or None, success=success, created_at=now))
    # Limpieza barata: los intentos de más de un día ya no sirven.
    await db.execute(delete(LoginAttempt).where(LoginAttempt.created_at < now - timedelta(days=1)))


async def check_credentials(db: AsyncSession, username: str, password: str) -> Admin | None:
    admin = await get_by_username(db, username)
    ok = await verify_secret(password, admin.password_hash if admin else None)
    if admin is None or not ok or not admin.is_active:
        return None
    return admin


async def create_session(
    db: AsyncSession, clock: Clock, admin: Admin, ip: str | None, user_agent: str | None
) -> str:
    now = clock.now()
    token = new_token()
    db.add(
        AdminSession(
            id=token_hash(token), admin_id=admin.id, created_at=now, last_activity_at=now,
            expires_at=now + ABSOLUTE_LIFETIME, ip=ip, user_agent=(user_agent or "")[:300] or None,
        )
    )
    admin.last_login_at = now
    return token


async def resolve_session(db: AsyncSession, clock: Clock, token: str) -> AdminSession | None:
    """Sesión válida o None. Expira tras N minutos sin actividad (y a las 12 h en cualquier caso)."""
    sess = await db.get(AdminSession, token_hash(token))
    if sess is None or sess.revoked_at is not None:
        return None
    now = clock.now()
    idle = timedelta(minutes=get_settings().session_idle_minutes)
    if now >= sess.expires_at or now - sess.last_activity_at >= idle or not sess.admin.is_active:
        sess.revoked_at = now
        await db.commit()
        return None
    if now - sess.last_activity_at >= ACTIVITY_WRITE_EVERY:
        sess.last_activity_at = now
        await db.commit()
    return sess


async def revoke_session(db: AsyncSession, clock: Clock, token: str) -> None:
    sess = await db.get(AdminSession, token_hash(token))
    if sess is not None and sess.revoked_at is None:
        sess.revoked_at = clock.now()


async def is_session_alive(db: AsyncSession, clock: Clock, token: str) -> bool:
    """Como resolve_session pero de solo lectura: un SSE abierto no extiende la sesión."""
    sess = await db.get(AdminSession, token_hash(token))
    if sess is None or sess.revoked_at is not None or not sess.admin.is_active:
        return False
    now = clock.now()
    idle = timedelta(minutes=get_settings().session_idle_minutes)
    return now < sess.expires_at and now - sess.last_activity_at < idle
