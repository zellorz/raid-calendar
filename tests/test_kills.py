from datetime import UTC, datetime, timedelta

import httpx
import pytest

from raid_calendar.core.instances import ENCOUNTERS, Instance
from raid_calendar.core.weeks import WEEK, week_bounds, week_start_of
from raid_calendar.models import Character
from raid_calendar.services import kills, warcraft_logs
from raid_calendar.services.warcraft_logs import LogFight, LogPlayer

THIS_WEEK = week_start_of(datetime.now(UTC))
START, _ = week_bounds(THIS_WEEK)
BANDALAR, DECAY, ONYXIA, DUNGEON = 3337, 3344, 251084, 10255


def report(code: str, start: datetime, *fights: tuple[int, list[int]]) -> dict:
    return {
        "code": code,
        "startTime": start.timestamp() * 1000,
        "fights": [
            {
                "id": n,
                "encounterID": encounter,
                "startTime": 60_000 * (n - 1),
                "endTime": 60_000 * n,
                "kill": True,
                "bossPercentage": 0,
                "friendlyPlayers": players,
            }
            for n, (encounter, players) in enumerate(fights, 1)
        ],
        "masterData": {
            "actors": [
                {"id": 1, "name": "Tizona Vega", "subType": "Druid"},
                {"id": 2, "name": "Other", "subType": "Mage"},
            ]
        },
    }


@pytest.fixture
def logs(monkeypatch):
    state = {"reports": [], "status": 200, "asked": []}

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/oauth/token":
            return httpx.Response(200, json={"access_token": "t"})
        state["asked"].append(request)
        character = None
        if b"Tizona Vega" in request.content:
            character = {"recentReports": {"data": state["reports"]}}
        return httpx.Response(
            state["status"], json={"data": {"characterData": {"character": character}}}
        )

    original = httpx.Client
    monkeypatch.setattr(
        warcraft_logs.httpx,
        "Client",
        lambda **options: original(transport=httpx.MockTransport(handle), **options),
    )
    monkeypatch.setattr(warcraft_logs, "_token", None)
    return state


@pytest.fixture
def character(client, make_player):
    player, _ = make_player("Pau")
    return client.post(
        f"/api/players/{player['id']}/characters",
        json={"name": "Tizona Vega", "wow_class": "druid", "role": "tank"},
    ).json()


def read_saves(client, character, week=THIS_WEEK) -> dict:
    saves = client.get(f"/api/weeks/{week}").json()["saves"]
    return {s["instance"]: s for s in saves if s["character_id"] == character["id"]}


def test_kills_with_other_people(client, db, logs, character):
    logs["reports"] = [
        # In the dungeon and in Decay it was somebody else
        report("pug1", START, (BANDALAR, [1, 2]), (DUNGEON, [1]), (DECAY, [2])),
        report("copy", START, (BANDALAR, [1, 2])),
        report("before", START - timedelta(hours=1), (ONYXIA, [1])),
        report("ages", START - 2 * WEEK, (DECAY, [1])),
    ]
    kills.refresh_old(db)
    saves = read_saves(client, character)
    assert saves == {
        "hyjal_summit": {
            "character_id": character["id"],
            "instance": "hyjal_summit",
            "bosses": 1,
            "source": "log",
            "reports": ["pug1"],
        }
    }
    assert list(read_saves(client, character, THIS_WEEK - WEEK)) == ["onyxias_lair"]
    assert read_saves(client, character, THIS_WEEK - 2 * WEEK) == {}


def test_not_asked_all_the_time(db, logs, character):
    kills.refresh_old(db)
    asked = len(logs["asked"])
    kills.refresh_old(db)
    assert len(logs["asked"]) == asked


def test_errors_are_not_repeated(client, db, logs, character):
    logs["status"] = 429
    kills.refresh_old(db)
    asked = len(logs["asked"])
    kills.refresh_old(db)
    assert len(logs["asked"]) == asked
    assert read_saves(client, character) == {}


def test_a_log_wins_over_what_is_marked_by_hand(client, db, logs, character):
    save = {
        "character_id": character["id"],
        "instance": "hyjal_summit",
        "week": THIS_WEEK.isoformat(),
    }
    client.put("/api/saves", json=save | {"bosses": 5})
    assert read_saves(client, character)["hyjal_summit"]["bosses"] == 5

    logs["reports"] = [report("pug1", START, (BANDALAR, [1]), (DECAY, [1]))]
    kills.refresh_old(db)
    found = read_saves(client, character)["hyjal_summit"]
    assert (found["source"], found["bosses"]) == ("log", 2)
    for bosses in (0, 5):  # and it cannot be changed or removed
        assert client.put("/api/saves", json=save | {"bosses": bosses}).status_code == 409


def test_a_new_name_starts_again(client, db, logs, character):
    logs["reports"] = [report("pug1", START, (BANDALAR, [1]))]
    kills.refresh_old(db)
    client.put(
        f"/api/characters/{character['id']}",
        json={"name": "Lunara Fosc", "wow_class": "mage", "role": "dps"},
    )
    kills.refresh_old(db)
    assert read_saves(client, character) == {}


def test_the_log_arrives_after_blizzard(client, db, character):
    args = (db, character["id"], Instance.ONYXIAS_LAIR, "Onyxia", START)
    kills.add_kill(*args)
    assert read_saves(client, character)["onyxias_lair"]["reports"] == []
    kills.add_kill(*args, "abc")
    kills.add_kill(*args)
    assert read_saves(client, character)["onyxias_lair"]["reports"] == ["abc"]


def test_raids_of_a_character(client, db, make_raid, character, admin):
    client.headers.update(admin)  # weeks that have passed
    url = f"/api/characters/{character['id']}/raids"
    past, future = make_raid("2026-12-10T21:30"), make_raid("2099-12-10T21:30")
    for raid in (past, future):
        client.put(
            f"/api/raids/{raid['id']}/signups/{character['player_id']}",
            json={"status": "yes", "character_id": character["id"]},
        )
    client.put(f"/api/raids/{past['id']}/kills", json={"bosses": ["Chillhowl", "Amethrax"]})
    # One of them again, with other people
    kills.add_kill(db, character["id"], Instance.BARROW_DEEPS, "Chillhowl", START)
    kills.add_kill(db, character["id"], Instance.ONYXIAS_LAIR, "Onyxia", START)
    assert client.get(url).json() == {"raids": 1, "bosses": 3}


def test_looking_for_my_logs_now(client, db, character, monkeypatch):
    now = datetime.now(UTC)
    asked = []

    def fetch(name, ruleset):
        asked.append(name)
        people = (LogPlayer(1, character["name"], "mage"),)
        number = next(iter(ENCOUNTERS))
        fight = LogFight(1, number, now - timedelta(minutes=5), now, True, 0, people)
        return {"newlog1": [fight]}, 0

    monkeypatch.setattr(kills, "fetch_logs", fetch)
    monkeypatch.setattr(kills, "fetch_owners", lambda codes: {})
    url = f"/api/players/{character['player_id']}/logs/refresh"
    assert client.post(url).json() == {"found": 1}
    # Nobody can ask again at once, whoever it is
    assert client.post(url).status_code == 429
    assert sorted(asked) == sorted(set(asked))
    row = db.get(Character, character["id"])
    row.logs_checked_at = now - timedelta(minutes=10)
    db.flush()
    assert client.post(url).json() == {"found": 0}
