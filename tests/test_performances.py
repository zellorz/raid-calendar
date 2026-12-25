"""What each character did in each boss."""

from collections import Counter
from datetime import timedelta

import pytest
from sqlalchemy import select

from raid_calendar.models import BossLog, BossPull, Raid
from raid_calendar.services import performances, warcraft_logs
from raid_calendar.services.performances import fill_performances


def player(name: str, amount: float, percent: float | None = 50) -> dict:
    return {"name": name, "class": "Mage", "spec": "x", "amount": amount, "rankPercent": percent}


def fight(number: int, **groups: list[dict]) -> dict:
    roles = {name: {"characters": groups.get(name, [])} for name in ("tanks", "healers", "dps")}
    return {"fightID": number, "roles": roles, "speed": {"rankPercent": 58}}


@pytest.fixture
def rankings(monkeypatch):
    """What Warcraft Logs answers: metric -> fights. It also counts the questions."""
    state = {"default": [], "hps": [], "asked": 0}

    def ask(code: str, metric: str) -> dict:
        state["asked"] += 1
        return {"data": state[metric]}

    monkeypatch.setattr(performances, "ask_rankings", ask)
    monkeypatch.setattr(performances, "count_deaths", lambda code, fights: Counter({3: 2, 4: 12}))
    monkeypatch.setattr(performances, "_asked", {})
    return state


@pytest.fixture
def raid(db, make_raid):
    found = db.get(Raid, make_raid("2026-12-19T21:30")["id"])
    for number, boss, is_kill in ((3, "Chillhowl", True), (4, "Amethrax", False)):
        moment = found.starts_at + timedelta(minutes=number)
        pull = {"started_at": moment, "ended_at": moment + timedelta(minutes=1)}
        found.pulls.append(
            BossPull(report="abcdefgh", fight_id=number, boss=boss, is_kill=is_kill, **pull)
        )
    found.boss_logs.append(BossLog(boss="Chillhowl", wipes=0, kill_seconds=60))
    db.commit()
    return found


def test_each_role_with_its_number(client, db, rankings, raid, make_player):
    _, mage = make_player("Pau")
    _, priest = make_player("Laia")
    rankings["default"] = [
        # Healers come here too, with the little damage they did
        fight(
            3,
            dps=[player(mage["name"], 395.4, 27.7), player("Somebody Else", 900)],
            healers=[player("Laiachar", 1.8, 96)],
        ),
        fight(9, dps=[player(mage["name"], 1)]),  # a fight of another raid in the same log
    ]
    rankings["hps"] = [fight(3, healers=[player("Laiachar", 512.3, None)])]
    fill_performances(db)
    db.expire_all()

    read = client.get(f"/api/raids/{raid.id}").json()
    assert read["boss_logs"][0]["deaths"] == 2
    assert read["boss_logs"][0]["speed_percent"] == 58
    assert read["deaths"] == 14  # also the wipes at the other boss
    assert {row["character_id"]: row for row in read["performances"]} == {
        mage["id"]: {
            "character_id": mage["id"],
            "boss": "Chillhowl",
            "role": "dps",
            "amount": 395.4,
            "percent": 27.7,
        },
        priest["id"]: {
            "character_id": priest["id"],
            "boss": "Chillhowl",
            "role": "healer",
            "amount": 512.3,
            "percent": None,
        },
    }
    [row] = client.get(f"/api/characters/{mage['id']}/performances").json()
    assert (row["raid_id"], row["instance"], row["amount"]) == (raid.id, "barrow_deeps", 395.4)


def test_it_asks_only_when_needed(client, db, rankings, raid, make_player, monkeypatch):
    _, mage = make_player("Pau")
    rankings["default"] = [fight(3, dps=[player(mage["name"], 300)])]

    def fill() -> int:
        before = rankings["asked"]
        fill_performances(db)
        db.expire_all()
        return rankings["asked"] - before

    assert fill() == 2  # damage and healing
    performances._asked.clear()
    assert fill() == 0
    # Read in the first hours: once more a day later, when the parses are settled
    raid.performances_at = raid.starts_at + timedelta(hours=5)
    db.commit()
    rankings["default"] = [fight(3, dps=[player(mage["name"], 300, 41)])]
    assert fill() == 2
    [row] = client.get(f"/api/characters/{mage['id']}/performances").json()
    assert row["percent"] == 41

    # An empty answer removes nothing
    raid.performances_at, rankings["default"] = None, []
    db.commit()
    performances._asked.clear()
    assert fill() == 2
    assert len(client.get(f"/api/characters/{mage['id']}/performances").json()) == 1


def test_an_unexpected_answer_does_not_stop_the_rest(db, rankings, raid):
    rankings["default"] = [{"fightID": 3}]
    fill_performances(db)
    assert db.scalar(select(Raid.performances_at)) is None


def test_they_go_with_the_log(client, admin, db, rankings, raid, make_player):
    _, mage = make_player("Pau")
    rankings["default"] = [fight(3, dps=[player(mage["name"], 300)])]
    raid.log_url = "https://forever.warcraftlogs.com/reports/abcdefgh"
    db.commit()
    fill_performances(db)
    url = f"/api/raids/{raid.id}"
    assert len(client.get(url).json()["performances"]) == 1
    client.patch(url, json={"log_url": None}, headers=admin)
    assert client.get(url).json()["performances"] == []


def test_only_people_count_as_deaths(monkeypatch):
    kinds = [("Mage", 3), ("Pet", 3), ("Priest", 3), ("NPC", 4), ("Mage", 4)]
    entries = [{"type": kind, "fight": fight} for kind, fight in kinds]
    table = {"data": {"entries": entries}}
    body = {"data": {"reportData": {"report": {"table": table}}}}
    monkeypatch.setattr(warcraft_logs, "_ask", lambda query, **variables: body)
    assert warcraft_logs.count_deaths("abcdefgh", [3, 4]) == {3: 2, 4: 1}
    monkeypatch.setattr(warcraft_logs, "_ask", lambda query, **variables: {"errors": []})
    assert warcraft_logs.count_deaths("abcdefgh", [3]) is None


def test_records_are_the_ones_before_that_raid(client, db, make_raid):
    ids = [make_raid(f"2026-12-{day}T21:30")["id"] for day in (10, 17, 24)]
    for raid_id, seconds in zip(ids, (200, 180, 190), strict=True):
        db.add(BossLog(raid_id=raid_id, boss="Chillhowl", wipes=0, kill_seconds=seconds))
    db.commit()
    records = [client.get(f"/api/raids/{raid_id}/records").json() for raid_id in ids]
    assert records == [{}, {"Chillhowl": 200}, {"Chillhowl": 180}]
