"""Hash de contraseñas y PIN con bcrypt (en hilo aparte: bcrypt bloquea la CPU)."""

import hashlib
import re
import secrets

import bcrypt
from starlette.concurrency import run_in_threadpool

from app.config import get_settings
from app.errors import ValidationFailed

PIN_RE = re.compile(r"^[0-9]{4,6}$")
MIN_PASSWORD = 8

# Hash de relleno para que un usuario inexistente tarde lo mismo que uno real.
_DUMMY_HASH = bcrypt.hashpw(b"dummy-password", bcrypt.gensalt(4)).decode()


def _hash_sync(secret: str, rounds: int) -> str:
    return bcrypt.hashpw(secret.encode(), bcrypt.gensalt(rounds)).decode()


def _check_sync(secret: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(secret.encode(), hashed.encode())
    except ValueError:
        return False


async def hash_secret(secret: str) -> str:
    return await run_in_threadpool(_hash_sync, secret, get_settings().bcrypt_rounds)


async def verify_secret(secret: str, hashed: str | None) -> bool:
    return await run_in_threadpool(_check_sync, secret, hashed or _DUMMY_HASH) and hashed is not None


def validate_password(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise ValidationFailed(f"La contraseña debe tener al menos {MIN_PASSWORD} caracteres.", field="password")


def validate_pin(pin: str) -> None:
    if not PIN_RE.fullmatch(pin):
        raise ValidationFailed("El PIN debe tener de 4 a 6 dígitos.", field="pin")


def new_token(prefix: str = "") -> str:
    return prefix + secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
