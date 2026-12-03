"""Configuración del servidor (variables de entorno o server/.env)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVER_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=SERVER_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    env: Literal["development", "production", "test"] = "development"
    host: str = "0.0.0.0"
    port: int = 8080
    workers: int = 1

    database_url: str = "postgresql+psycopg://comedor:comedor@localhost:5432/comedor"
    # Solo pruebas: se borra y se recrea en cada corrida de pytest.
    test_database_url: str | None = None
    db_pool_size: int = 10
    db_max_overflow: int = 20

    # Carpeta con el build de admin/ (pnpm build:admin). Configurable para despliegues.
    static_dir: Path = SERVER_DIR / "app" / "static"
    # Logo del encabezado del Excel (versión clara, sobre franja marina). Es una copia reducida
    # de public/safe-demo_logo-blc-Photoroom.png (268×186) para no inflar cada reporte.
    report_logo_path: Path = SERVER_DIR / "app" / "assets" / "report_logo.png"

    time_zone: str = "America/Mexico_City"
    session_idle_minutes: int = 15
    cookie_secure: bool = False  # True si el servidor se publica con HTTPS
    pg_dump_path: str = "pg_dump"
    # Costo de bcrypt (las pruebas lo bajan para ir rápido).
    bcrypt_rounds: int = 12
    login_rate_limit_per_minute: int = 5
    visitor_max_failures: int = 5
    visitor_lock_seconds: int = 60

    @property
    def is_dev(self) -> bool:
        return self.env == "development"


@lru_cache
def get_settings() -> Settings:
    return Settings()
