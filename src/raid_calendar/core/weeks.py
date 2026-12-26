"""Raid weeks: from one weekly reset to the next.

Blizzard gives the European reset as Wednesday 05:00 CET, which is 04:00 UTC. It has not said
what happens with daylight saving time, so the reset is kept fixed in UTC.
A week is identified by the date of the Wednesday it starts on.
"""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from raid_calendar.core.config import settings

RESET_WEEKDAY = 2  # Monday is 0, so Wednesday is 2
RESET_TIME = time(4, 0, tzinfo=UTC)
WEEK = timedelta(days=7)
NIGHT_ENDS = 6  # o'clock, for the group. Later than that nobody is raiding


def week_start_of(moment: datetime) -> date:
    """Return the Wednesday whose reset opened the raid week that contains `moment`."""
    # Shifting by the reset hour turns "before 04:00" into the previous day
    shifted = moment.astimezone(UTC) - timedelta(hours=RESET_TIME.hour)
    return shifted.date() - timedelta(days=(shifted.weekday() - RESET_WEEKDAY) % 7)


def utc_now() -> datetime:
    return datetime.now(UTC)


def is_past_week(moment: datetime) -> bool:
    """The reset has come since then: the save is gone, and that week is history."""
    return week_start_of(moment) < week_start_of(utc_now())


def week_bounds(week: date) -> tuple[datetime, datetime]:
    """Return the first moment of the week and the first moment of the next one."""
    start = datetime.combine(week, RESET_TIME)
    return start, start + WEEK


def night_end(moment: datetime) -> datetime:
    """When the night of a raid is over: the next 06:00, also for one that starts at 01:00."""
    local = moment.astimezone(ZoneInfo(settings.timezone))
    end = local.replace(hour=NIGHT_ENDS, minute=0, second=0, microsecond=0)
    return end if local < end else end + timedelta(days=1)
