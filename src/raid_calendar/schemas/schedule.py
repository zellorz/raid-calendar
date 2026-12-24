from datetime import date
from typing import Annotated

from pydantic import AfterValidator, BaseModel

from raid_calendar.services.schedules import is_hour


def check_hours(hours: set[int]) -> set[int]:
    if not all(is_hour(hour) for hour in hours):
        raise ValueError("Not an hour of the grid")
    return hours


class ScheduleWrite(BaseModel):
    week: date | None = None  # empty: the usual week
    hours: Annotated[set[int], AfterValidator(check_hours)]


class ScheduleRead(BaseModel):
    """What we know about when a person can come, from the least to the most certain."""

    player_id: int
    usual: list[int] | None = None
    week: list[int] | None = None  # it replaces the usual one
    raids: list[int] = []  # around the raids of this week where they said yes
