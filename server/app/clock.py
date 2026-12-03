from collections.abc import Callable
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import Request

from app.config import get_settings


class Clock:
    def __init__(self, tz: ZoneInfo, now_fn: Callable[[], datetime] | None = None) -> None:
        self.tz = tz
        self._now_fn = now_fn

    def now(self) -> datetime:

        if self._now_fn is not None:
            return self._now_fn().astimezone(self.tz)
        return datetime.now(self.tz)


class FixedClock(Clock):

    def __init__(self, tz: ZoneInfo, at: datetime) -> None:
        super().__init__(tz)
        self.at = at if at.tzinfo else at.replace(tzinfo=tz)

    def set(self, at: datetime) -> None:
        self.at = at if at.tzinfo else at.replace(tzinfo=self.tz)

    def now(self) -> datetime:
        return self.at.astimezone(self.tz)


def system_clock() -> Clock:
    return Clock(ZoneInfo(get_settings().time_zone))


def get_clock(request: Request) -> Clock:
    
    return request.app.state.clock
