from datetime import UTC, date, datetime

import pytest

from raid_calendar.core.instances import INSTANCES
from raid_calendar.core.weeks import week_bounds, week_start_of


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (datetime(2026, 12, 23, 3, 59, tzinfo=UTC), date(2026, 12, 16)),  # one minute before reset
        (datetime(2026, 12, 23, 4, 0, tzinfo=UTC), date(2026, 12, 23)),  # exactly at reset
        (datetime(2026, 12, 29, 23, 30, tzinfo=UTC), date(2026, 12, 23)),  # after midnight in Spain
        (datetime(2027, 1, 1, 12, 0, tzinfo=UTC), date(2026, 12, 30)),  # across the year
    ],
)
def test_week_start(moment, expected):
    assert week_start_of(moment) == expected


def test_week_lasts_seven_days_and_contains_its_start():
    start, end = week_bounds(date(2026, 12, 23))
    assert (end - start).days == 7
    assert week_start_of(start) == date(2026, 12, 23)
    assert week_start_of(end) == date(2026, 12, 30)


def test_role_targets_fill_the_raid():
    assert [info.size for info in INSTANCES.values()] == [10, 20]
    assert all(info.dps > 0 for info in INSTANCES.values())


def test_raid_after_midnight_on_reset_night_stays_in_the_old_week(client, make_raid):
    raid = make_raid("2026-12-30T00:30")  # Wednesday, but before the 05:00 reset
    assert raid["week"] == "2026-12-23"
    week = client.get("/api/weeks/2026-12-23").json()
    assert [r["id"] for r in week["raids"]] == [raid["id"]]
    assert client.get("/api/weeks/2026-12-30").json()["raids"] == []


@pytest.mark.parametrize(
    ("typed", "utc_hour"),
    [("2026-12-26T21:30", 20), ("2027-07-10T21:30", 19)],  # winter and summer time
)
def test_times_are_local(make_raid, typed, utc_hour):
    starts_at = datetime.fromisoformat(make_raid(typed)["starts_at"])
    assert starts_at.astimezone(UTC).hour == utc_hour


def test_week_must_start_on_wednesday(client):
    assert client.get("/api/weeks/2026-12-24").status_code == 422


def test_current_week(client):
    assert client.get("/api/weeks/current").json()["is_current"] is True
