"""Respaldo con pg_dump (formato custom, -Fc). La restauración se documenta en MANUAL.md, no en la UI."""

import os
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path

from sqlalchemy.engine import make_url

from app.errors import BusinessError

TIMEOUT_SECONDS = 600


class BackupError(BusinessError):
    status_code = 500


def _conn(database_url: str) -> tuple[str, dict[str, str]]:
    """URI para pg_dump sin contraseña; la contraseña va en PGPASSWORD (no aparece en la línea de comandos)."""
    url = make_url(database_url)
    env = dict(os.environ)
    if url.password:
        env["PGPASSWORD"] = url.password
    plain = url.set(drivername="postgresql", password=None)
    return plain.render_as_string(hide_password=False), env


def filename(now: datetime) -> str:
    return f"comedor_respaldo_{now:%Y-%m-%d_%H%M}.dump"


def _run(args: list[str], env: dict[str, str], timeout: int) -> subprocess.CompletedProcess[bytes]:
    try:
        return subprocess.run(args, env=env, capture_output=True, timeout=timeout, check=False,
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except FileNotFoundError as exc:
        raise BackupError(f"No se encontró pg_dump en «{args[0]}». Revise PG_DUMP_PATH en el .env.") from exc
    except subprocess.TimeoutExpired as exc:
        raise BackupError("El respaldo tardó demasiado y se canceló.") from exc


def version(pg_dump: str) -> str:
    proc = _run([pg_dump, "--version"], dict(os.environ), 15)
    if proc.returncode != 0:
        raise BackupError("pg_dump no respondió correctamente.")
    return proc.stdout.decode(errors="replace").strip()


def dump(pg_dump: str, database_url: str) -> Path:
    """Genera el respaldo en un archivo temporal y devuelve su ruta (el llamador lo borra)."""
    uri, env = _conn(database_url)
    fd, name = tempfile.mkstemp(prefix="comedor_", suffix=".dump")
    os.close(fd)
    path = Path(name)
    try:
        proc = _run([pg_dump, "-Fc", "--no-owner", "-f", str(path), "-d", uri], env, TIMEOUT_SECONDS)
        if proc.returncode != 0:
            detail = proc.stderr.decode(errors="replace").strip().splitlines()
            raise BackupError("pg_dump falló: " + (detail[-1] if detail else f"código {proc.returncode}"))
        if path.stat().st_size == 0:
            raise BackupError("pg_dump generó un archivo vacío.")
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    return path
