"""When each person could raid, to choose the dates to propose.

Nobody is signed up because of this: saying yes to a raid is still up to each one.
"""

from datetime import date
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from raid_calendar.core.config import settings
from raid_calendar.core.weeks import week_bounds
from raid_calendar.models import Player, Raid, Schedule, Signup, SignupStatus

FIRST_HOUR = 10  # a day goes from 10:00 to 02:00
HOURS_PER_DAY = 16
RAID_HOURS = 3  # what we take a raid to last


def is_hour(hour: int) -> bool:
    """If it is in the grid. The numbers are explained in the Schedule model."""
    day, rest = divmod(hour - FIRST_HOUR, 24)
    return 0 <= day < 7 and rest < HOURS_PER_DAY


def find_schedule(db: Session, player_id: int, week: date | None) -> Schedule | None:
    return db.scalar(select(Schedule).filter_by(player_id=player_id, week=week))


def raid_hours(db: Session, week: date) -> dict[int, set[int]]:
    """The hours that people gave away by saying yes to a raid."""
    start, end = week_bounds(week)
    query = (
        select(Signup.player_id, Raid.starts_at)
        .join(Raid, Raid.id == Signup.raid_id)
        .where(Raid.starts_at >= start, Raid.starts_at < end, Signup.status == SignupStatus.YES)
    )
    found: dict[int, set[int]] = {}
    for player_id, starts_at in db.execute(query):
        local = starts_at.astimezone(ZoneInfo(settings.timezone))
        first = (local.date() - week).days * 24 + local.hour
        hours = filter(is_hour, range(first, first + RAID_HOURS))
        found.setdefault(player_id, set()).update(hours)
    return found


def get_schedules(db: Session, week: date) -> list[dict]:
    rows = db.scalars(select(Schedule).where(Schedule.week.is_(None) | (Schedule.week == week)))
    saved = {(row.player_id, row.week): sorted(row.hours) for row in rows}
    raids = raid_hours(db, week)
    return [
        {
            "player_id": player_id,
            "usual": saved.get((player_id, None)),
            "week": saved.get((player_id, week)),
            "raids": sorted(raids.get(player_id, [])),
        }
        for player_id in db.scalars(select(Player.id).order_by(Player.id))
    ]
