from collections.abc import AsyncIterator

from fastapi import Request
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.config import Settings

ASYNC_DRIVER = "postgresql+asyncpg"


def async_url(url: str) -> str:
    
    return make_url(url).set(drivername=ASYNC_DRIVER).render_as_string(hide_password=False)


def make_engine(settings: Settings, url: str | None = None) -> AsyncEngine:
    return create_async_engine(
        async_url(url or settings.database_url),
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_pre_ping=True,
    )


def make_sessionmaker(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    
    maker: async_sessionmaker[AsyncSession] = request.app.state.sessionmaker
    async with maker() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
