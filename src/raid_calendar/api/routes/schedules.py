from datetime import date

from fastapi import APIRouter, HTTPException, status

from raid_calendar.api.deps import DbSession
from raid_calendar.api.routes.players import get_player
from raid_calendar.api.routes.weeks import check_week
from raid_calendar.core import weeks
from raid_calendar.models import Schedule
from raid_calendar.schemas.schedule import ScheduleRead, ScheduleWrite
from raid_calendar.services.schedules import find_schedule, get_schedules

router = APIRouter(tags=["schedules"])


def check_open(week: date) -> None:
    check_week(week)
    if week < weeks.week_start_of(weeks.utc_now()):
        raise HTTPException(status.HTTP_409_CONFLICT, "A past week cannot change")


@router.get("/weeks/{week}/schedules")
def read_schedules(week: date, db: DbSession) -> list[ScheduleRead]:
    """When everyone could raid that week. It includes whoever has said nothing."""
    check_week(week)
    return [ScheduleRead(**row) for row in get_schedules(db, week)]


@router.put("/players/{player_id}/schedule", status_code=status.HTTP_204_NO_CONTENT)
def write_schedule(player_id: int, data: ScheduleWrite, db: DbSession) -> None:
    get_player(db, player_id)
    if data.week is not None:
        check_open(data.week)
    schedule = find_schedule(db, player_id, data.week)
    if schedule is None:
        schedule = Schedule(player_id=player_id, week=data.week)
        db.add(schedule)
    schedule.hours = sorted(data.hours)
    db.commit()


@router.delete("/players/{player_id}/schedule/{week}", status_code=status.HTTP_204_NO_CONTENT)
def delete_schedule(player_id: int, week: date, db: DbSession) -> None:
    """Go back to the usual hours in that week."""
    check_open(week)
    if schedule := find_schedule(db, player_id, week):
        db.delete(schedule)
        db.commit()
