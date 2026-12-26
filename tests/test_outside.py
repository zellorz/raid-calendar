"""Numbers of our characters in raids with other people."""

from datetime import UTC, datetime, timedelta

import pytest

from raid_calendar.models import BossPull, OutsideLog, Performance
from raid_calendar.services import outside
from raid_calendar.services.warcraft_logs import LogError, SeenKill

BANDALAR, DECAY, DUNGEON = 3337, 3344, 10255
MONDAY = datetime(2026, 12, 14, 21, tzinfo=UTC)  # in the week that starts on the 9th


@pytest.fixture
def logs(monkeypatch):
    """Two bosses where Paucar did 300 and 400."""
    state = {"asked": [], "amount": 300, "error": None}

    def ask(code: str, metric: str) -> dict:
        state["asked"].append((code, metric))
        if state["error"]:
            raise state["error"]
        fights = []
        for number, encounter in ((1, BANDALAR), (2, DECAY)):
            mine = {"name": "Pauchar", "amount": state["amount"] + 100 * number, "rankPercent": 40}
            roles = {"tanks": [], "healers": [], "dps": [mine, mine | {"name": "Stranger"}]}
            fights.append(
                {
                    "fightID": number,
                    "encounter": {"id": encounter},
                    "roles": {role: {"characters": people} for role, people in roles.items()},
                }
            )
        return {"data": fights}

    monkeypatch.setattr(outside, "ask_rankings", ask)
    monkeypatch.setattr(outside, "BATCH_EVERY", timedelta(0))
    monkeypatch.setattr(outside, "_next_batch", datetime.min.replace(tzinfo=UTC))
    return state


def seen(*fights: tuple[int, int], report: str = "pug", at: datetime = MONDAY) -> list[SeenKill]:
    return [SeenKill(number, encounter, at, report) for number, encounter in fights]


def read(client, character: dict) -> list[tuple]:
    rows = client.get(f"/api/characters/{character['id']}/performances").json()
    return [(row["boss"], row["amount"], row["raid_id"], row["url"]) for row in rows]


def test_they_count_for_the_character(client, db, logs, make_player):
    _, character = make_player("Pau")
    outside.note_kills(db, seen((1, BANDALAR), (3, DUNGEON)), is_new=False)
    outside.fill_outside(db)
    url = "https://forever.warcraftlogs.com/reports/pug?fight=1"
    # Not Decay: in that one it was not there, as far as we know
    assert read(client, character) == [("Bandalar", 400, None, url)]

    outside.note_kills(db, seen((1, BANDALAR)), is_new=False)
    outside.fill_outside(db)
    assert len(logs["asked"]) == 2  # nothing new, so nothing else to ask
    outside.note_kills(db, seen((2, DECAY)), is_new=False)  # the log went on
    outside.fill_outside(db)
    assert {row[0] for row in read(client, character)} == {"Bandalar", "Ancient of Decay"}


def test_a_raid_of_ours_is_not_repeated(client, db, logs, make_player, make_raid):
    _, character = make_player("Pau")
    raid = make_raid("2026-12-14T21:30", "hyjal_summit")
    db.add(
        Performance(
            raid_id=raid["id"],
            boss="Bandalar",
            character_id=character["id"],
            role="dps",
            amount=900,
        )
    )
    pull = {"started_at": MONDAY, "ended_at": MONDAY, "is_kill": True}
    db.add(BossPull(raid_id=raid["id"], report="ours", boss="Bandalar", **pull))
    db.flush()
    kills = seen((1, BANDALAR), report="ours") + seen((1, BANDALAR), report="copy")
    outside.note_kills(db, kills, is_new=False)
    outside.fill_outside(db)
    assert {code for code, _ in logs["asked"]} == {"copy"}
    assert read(client, character) == [("Bandalar", 900, raid["id"], None)]


def test_it_reads_them_again_a_day_later(client, db, logs, make_player):
    _, character = make_player("Pau")
    killed_at = datetime.now(UTC) - timedelta(hours=2)
    outside.note_kills(db, seen((1, BANDALAR), at=killed_at), is_new=False)
    outside.fill_outside(db)
    outside.fill_outside(db)
    assert len(logs["asked"]) == 2
    log = db.get(OutsideLog, "pug")
    log.last_kill_at -= timedelta(days=1)
    log.read_at -= timedelta(days=1)
    logs["amount"] = 500
    db.commit()
    outside.fill_outside(db)
    outside.fill_outside(db)
    assert len(logs["asked"]) == 4
    assert [row[1] for row in read(client, character)] == [600]


def test_an_error_leaves_it_for_later(client, db, logs, make_player):
    _, character = make_player("Pau")
    outside.note_kills(db, seen((1, BANDALAR)), is_new=False)
    db.commit()
    logs["error"] = LogError("Warcraft Logs limit reached")
    outside.fill_outside(db)
    assert read(client, character) == []
    logs["error"] = None
    outside.fill_outside(db)
    assert len(read(client, character)) == 1
