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
    port: int = 4563
    workers: int = 1

    database_url: str = "postgresql+psycopg://comedor:comedor@localhost:5432/comedor"

    test_database_url: str | None = None
    db_pool_size: int = 10
    db_max_overflow: int = 20

    static_dir: Path = SERVER_DIR / "app" / "static"

    report_logo_path: Path = SERVER_DIR / "app" / "assets" / "report_logo.png"

    time_zone: str = "America/Mexico_City"
    session_idle_minutes: int = 15
    cookie_secure: bool = False  
    pg_dump_path: str = "pg_dump"
    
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
