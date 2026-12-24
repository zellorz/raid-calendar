"""When each person could raid, to choose the dates to propose.

Nobody is signed up because of this: saying yes to a raid is still up to each one.
"""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from raid_calendar.models import Player, Schedule

FIRST_HOUR = 10  # a day goes from 10:00 to 02:00
HOURS_PER_DAY = 16


def is_hour(hour: int) -> bool:
    """If it is in the grid. The numbers are explained in the Schedule model."""
    day, rest = divmod(hour - FIRST_HOUR, 24)
    return 0 <= day < 7 and rest < HOURS_PER_DAY


def find_schedule(db: Session, player_id: int, week: date | None) -> Schedule | None:
    return db.scalar(select(Schedule).filter_by(player_id=player_id, week=week))


def get_schedules(db: Session, week: date) -> list[dict]:
    rows = db.scalars(select(Schedule).where(Schedule.week.is_(None) | (Schedule.week == week)))
    saved = {(row.player_id, row.week): sorted(row.hours) for row in rows}
    return [
        {
            "player_id": player_id,
            "usual": saved.get((player_id, None)),
            "week": saved.get((player_id, week)),
        }
        for player_id in db.scalars(select(Player.id).order_by(Player.id))
    ]
