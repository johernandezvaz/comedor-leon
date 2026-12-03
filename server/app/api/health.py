from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.clock import Clock, get_clock

router = APIRouter(tags=["health"])


class HealthOut(BaseModel):
    status: str
    server_time: datetime
    time_zone: str
    version: str


@router.get("/api/health", response_model=HealthOut)
async def health(clock: Clock = Depends(get_clock)) -> HealthOut:
    from app import __version__

    return HealthOut(
        status="ok", server_time=clock.now(), time_zone=str(clock.tz), version=__version__
    )
