"""Administradores (roles ADMIN y VIEWER)."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import BusinessError, NotFoundError, ValidationFailed
from app.models import Admin
from app.services.passwords import hash_secret, validate_password, validate_pin, verify_secret

ROLES = ("ADMIN", "VIEWER")


async def ensure_pin_unique(db: AsyncSession, pin: str, *, exclude_id: int | None = None) -> None:
    """Dos administradores no pueden compartir PIN: authorized_by quedaría ambiguo.
    Como el hash lleva sal, se compara contra cada hash existente."""
    stmt = select(Admin.pin_hash).where(Admin.pin_hash.is_not(None))
    if exclude_id is not None:
        stmt = stmt.where(Admin.id != exclude_id)
    for pin_hash in await db.scalars(stmt):
        if await verify_secret(pin, pin_hash):
            raise ValidationFailed("Ese PIN ya lo usa otro administrador.", field="pin")


async def get_by_username(db: AsyncSession, username: str) -> Admin | None:
    return await db.scalar(select(Admin).where(func.lower(Admin.username) == username.strip().lower()))


async def create_admin(
    db: AsyncSession,
    *,
    username: str,
    full_name: str,
    role: str,
    password: str,
    pin: str | None,
    must_change: bool = True,
) -> Admin:
    username = username.strip()
    if not username or len(username) > 50:
        raise ValidationFailed("Usuario inválido.", field="username")
    if role not in ROLES:
        raise ValidationFailed("Rol inválido.", field="role")
    if await get_by_username(db, username) is not None:
        raise ValidationFailed("Ese usuario ya existe.", field="username")
    validate_password(password)
    pin_hash = None
    if role == "ADMIN":
        if not pin:
            raise ValidationFailed("Un administrador necesita PIN.", field="pin")
        validate_pin(pin)
        await ensure_pin_unique(db, pin)
        pin_hash = await hash_secret(pin)
    admin = Admin(
        username=username,
        full_name=" ".join(full_name.split()) or username,
        role=role,
        password_hash=await hash_secret(password),
        pin_hash=pin_hash,
        must_change_credentials=must_change,
        is_active=True,
    )
    db.add(admin)
    await db.flush()
    return admin


async def set_pin(db: AsyncSession, admin: Admin, pin: str) -> None:
    validate_pin(pin)
    await ensure_pin_unique(db, pin, exclude_id=admin.id)
    admin.pin_hash = await hash_secret(pin)


async def set_password(admin: Admin, password: str) -> None:
    validate_password(password)
    admin.password_hash = await hash_secret(password)


async def set_active(db: AsyncSession, actor: Admin, admin_id: int, active: bool) -> Admin:
    admin = await db.get(Admin, admin_id)
    if admin is None:
        raise NotFoundError("Administrador no encontrado.")
    if not active:
        if admin.id == actor.id:
            raise BusinessError("No puede desactivarse a sí mismo.")
        if admin.role == "ADMIN":
            others = await db.scalar(
                select(func.count()).where(Admin.role == "ADMIN", Admin.is_active.is_(True), Admin.id != admin.id)
            )
            if not others:
                raise BusinessError("No se puede desactivar al último administrador activo.")
    admin.is_active = active
    await db.flush()
    return admin
