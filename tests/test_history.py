"""All the kills of a character in Warcraft Logs, with anyone."""

import re
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from raid_calendar.models import Character, Performance
from raid_calendar.services import history
from raid_calendar.services.warcraft_logs import LogError

BANDALAR, DECAY = 3337, 3344
MONDAY = datetime(2026, 12, 14, 21, tzinfo=UTC)  # in the week that starts on the 9th


@pytest.fixture
def logs(monkeypatch):
    """What Warcraft Logs has: encounter -> kills, as (code, moment, spec, damage, healing)."""
    state = {"kills": {}, "asked": [], "spent": 0.1, "error": None}

    def ranks(encounter_id: int, metric: str) -> dict:
        return {
            "ranks": [
                {
                    "report": {"code": code, "fightID": encounter_id},
                    "startTime": at.timestamp() * 1000 - 60_000,
                    "duration": 60_000,
                    "spec": spec,
                    "amount": healing if metric == "hps" else damage,
                    "rankPercent": 40.5,
                }
                for code, at, spec, damage, healing in state["kills"][encounter_id]
            ]
        }

    def ask(name: str, ruleset: str, fields: str) -> tuple[dict, float]:
        if state["error"]:
            raise state["error"]
        if "zoneRankings" in fields:
            state["asked"].append("zones")
            totals = [
                {"encounter": {"id": number}, "totalKills": len(kills)}
                for number, kills in state["kills"].items()
            ]
            return {"z3002": {"rankings": totals}}, state["spent"]
        wanted = re.findall(r"encounterRankings\(encounterID: (\d+), metric: (\w+)\)", fields)
        state["asked"] += [(int(number), metric) for number, metric in wanted]
        return {f"b{number}": ranks(int(number), metric) for number, metric in wanted}, 0.1

    monkeypatch.setattr(history, "ask_character", ask)
    monkeypatch.setattr(history, "_rest_until", datetime.min.replace(tzinfo=UTC))
    return state


def refresh(client, db, character: dict) -> list[tuple]:
    """As if some hours had passed since the last time."""
    if history_at := db.get(Character, character["id"]).history_at:
        db.get(Character, character["id"]).history_at = history_at - timedelta(hours=7)
        db.commit()
    rows = client.post(f"/api/characters/{character['id']}/performances/refresh").json()
    return [(row["boss"], row["role"], row["amount"], row["raid_id"]) for row in rows]


def test_it_only_asks_for_what_is_new(client, db, logs, make_player):
    _, character = make_player("Pau")
    logs["kills"] = {BANDALAR: [("pug1", MONDAY, "Balance", 300, 5)], DECAY: []}
    assert refresh(client, db, character) == [("Bandalar", "dps", 300, None)]
    assert logs["asked"] == ["zones", (BANDALAR, "dps")]
    path = f"/api/characters/{character['id']}/performances"
    assert client.get(path).json()[0]["url"].endswith("/reports/pug1?fight=3337")
    client.post(f"{path}/refresh")  # too soon: it doesn't ask
    assert len(logs["asked"]) == 2

    assert len(refresh(client, db, character)) == 1
    assert logs["asked"][2:] == ["zones"]
    later = MONDAY + timedelta(days=7)
    logs["kills"][BANDALAR].append(("pug2", later, "Balance", 350, 5))
    assert [row[2] for row in refresh(client, db, character)] == [300, 350]


def test_healers_count_by_their_healing(client, db, logs, make_player):
    _, character = make_player("Pau", role="healer")
    logs["kills"] = {BANDALAR: [("pug1", MONDAY, "Restoration", 20, 280)]}
    assert refresh(client, db, character) == [("Bandalar", "healer", 280, None)]
    assert logs["asked"][1:] == [(BANDALAR, "dps"), (BANDALAR, "hps")]


def test_our_raids_are_not_repeated(client, db, logs, make_player, make_raid):
    _, character = make_player("Pau")
    raid = make_raid("2026-12-14T21:30", "hyjal_summit")
    ours = {"raid_id": raid["id"], "boss": "Bandalar", "character_id": character["id"]}
    db.add(Performance(**ours, role="dps", amount=900))
    db.flush()
    logs["kills"] = {BANDALAR: [("copy", MONDAY, "Balance", 890, 5)]}
    assert refresh(client, db, character) == [("Bandalar", "dps", 900, raid["id"])]


def test_recent_parses_are_asked_again(client, db, logs, make_player):
    _, character = make_player("Pau")
    recent = datetime.now(UTC) - timedelta(hours=2)
    logs["kills"] = {BANDALAR: [("pug1", recent, "Balance", 300, 5)]}
    refresh(client, db, character)
    refresh(client, db, character)
    assert logs["asked"].count((BANDALAR, "dps")) == 2


def test_an_error_keeps_what_there_was(client, db, logs, make_player):
    _, character = make_player("Pau")
    logs["error"] = LogError("Warcraft Logs limit reached")
    assert refresh(client, db, character) == []
    logs["error"] = None
    logs["kills"] = {BANDALAR: [("pug1", MONDAY, "Balance", 300, 5)]}
    assert len(refresh(client, db, character)) == 1


def test_it_stops_before_the_limit(client, db, logs, make_player):
    for name in ("Pau", "Laia", "Oriol"):
        make_player(name)
    logs["spent"] = 0.7
    history.fill_histories(db)
    assert logs["asked"] == ["zones"]
    done = db.scalars(select(Character).where(Character.history_at.is_not(None))).all()
    assert len(done) == 1
