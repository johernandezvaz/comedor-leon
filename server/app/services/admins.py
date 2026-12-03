from datetime import datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import BusinessError, NotFoundError, ValidationFailed
from app.models import Admin, AdminSession
from app.services.passwords import hash_secret, validate_password, validate_pin, verify_secret

ROLES = ("ADMIN", "VIEWER")


async def ensure_pin_unique(db: AsyncSession, pin: str, *, exclude_id: int | None = None) -> None:
    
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
            if not await _other_active_admins(db, admin.id):
                raise BusinessError("No se puede desactivar al último administrador activo.")
    admin.is_active = active
    await db.flush()
    return admin


async def _other_active_admins(db: AsyncSession, admin_id: int) -> int:
    return await db.scalar(
        select(func.count()).where(Admin.role == "ADMIN", Admin.is_active.is_(True), Admin.id != admin_id)
    ) or 0


async def revoke_sessions(db: AsyncSession, admin_id: int, now: datetime) -> None:
    """Cierra todas las sesiones web abiertas de un usuario (al desactivarlo o cambiarle la contraseña)."""
    await db.execute(
        update(AdminSession)
        .where(AdminSession.admin_id == admin_id, AdminSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )


async def update_admin(
    db: AsyncSession, actor: Admin, admin_id: int, *, full_name: str, role: str, pin: str | None
) -> Admin:
    admin = await db.get(Admin, admin_id)
    if admin is None:
        raise NotFoundError("Administrador no encontrado.")
    if role not in ROLES:
        raise ValidationFailed("Rol inválido.", field="role")
    name = " ".join(full_name.split())
    if not name or len(name) > 160:
        raise ValidationFailed("Capture el nombre.", field="full_name")
    if role != admin.role:
        if admin.id == actor.id:
            raise BusinessError("No puede cambiar su propio rol.", field="role")
        if admin.role == "ADMIN" and admin.is_active and not await _other_active_admins(db, admin.id):
            raise BusinessError("Debe quedar al menos un administrador activo.", field="role")
    if role == "ADMIN":
        if pin:
            await set_pin(db, admin, pin)
        elif admin.pin_hash is None:
            raise ValidationFailed("Un administrador necesita PIN.", field="pin")
    elif pin:
        raise ValidationFailed("Solo los administradores tienen PIN.", field="pin")
    admin.full_name = name
    admin.role = role
    if role == "VIEWER":
        admin.pin_hash = None  # un VIEWER no autoriza visitantes
    await db.flush()
    return admin


async def reset_password(db: AsyncSession, actor: Admin, admin_id: int, password: str, now: datetime) -> Admin:
    """Contraseña temporal: el usuario deberá cambiarla al entrar. Cierra sus sesiones abiertas."""
    admin = await db.get(Admin, admin_id)
    if admin is None:
        raise NotFoundError("Administrador no encontrado.")
    if admin.id == actor.id:
        raise BusinessError("No puede restablecer su propia contraseña; pídaselo a otro administrador.")
    await set_password(admin, password)
    admin.must_change_credentials = True
    await revoke_sessions(db, admin.id, now)
    await db.flush()
    return admin


async def reset_pin(db: AsyncSession, admin_id: int, pin: str) -> Admin:
    admin = await db.get(Admin, admin_id)
    if admin is None:
        raise NotFoundError("Administrador no encontrado.")
    if admin.role != "ADMIN":
        raise ValidationFailed("Solo los administradores tienen PIN.", field="pin")
    await set_pin(db, admin, pin)
    await db.flush()
    return admin
