from datetime import UTC, datetime

import httpx
import pytest

from raid_calendar.services import warcraft_logs
from raid_calendar.services.warcraft_logs import LogError, fetch_fights

URL = "https://forever.warcraftlogs.com/reports/aBcDeFgH12345678?fight=3"
REPORT_START = datetime(2026, 12, 26, 20, 0, tzinfo=UTC)  # half an hour before the raid
MINUTE = 60_000

ACTORS = [
    {"id": 1, "name": "Tizona Vega", "subType": "Druid"},
    {"id": 2, "name": "Brumal Rey", "subType": "Druid"},
    {"id": 3, "name": "Someone Else", "subType": "Priest"},
    {"id": 9, "name": "Just Passing", "subType": "Unknown"},
]


def fight(encounter: int, minute: int, players: list[int], left: float | None = None) -> dict:
    """A five minute attempt. `left` is the boss health in a wipe; without it, it is a kill."""
    return {
        "encounterID": encounter,
        "startTime": minute * MINUTE,
        "endTime": (minute + 5) * MINUTE,
        "kill": left is None,
        "bossPercentage": left or 0,
        "friendlyPlayers": players,
    }


@pytest.fixture
def answer(monkeypatch):
    """Replace Warcraft Logs with a fake that returns the given fights."""
    state = {"fights": [], "status": 200, "report": True, "queries": []}

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/oauth/token":
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        state["queries"].append(request)
        report = {
            "startTime": REPORT_START.timestamp() * 1000,
            "fights": state["fights"],
            "masterData": {"actors": ACTORS},
        }
        body = {"data": {"reportData": {"report": report if state["report"] else None}}}
        return httpx.Response(state["status"], json=body)

    original = httpx.Client
    monkeypatch.setattr(
        warcraft_logs.httpx,
        "Client",
        lambda **kwargs: original(transport=httpx.MockTransport(handle), **kwargs),
    )
    monkeypatch.setattr(warcraft_logs, "_token", None)
    return state


@pytest.fixture
def group(client, make_raid):
    """A Barrow Deeps raid and three players. Brumal typed only the first name."""
    ids = {}
    for name in ["Tizona Vega", "Brumal", "Ausente Sol"]:
        body = {"name": f"nick {name}", "device_id": f"device {name}".ljust(16)}
        player = client.post("/api/players", json=body).json()
        ids[name] = client.post(
            f"/api/players/{player['id']}/characters",
            json={"name": name, "wow_class": "druid", "role": "dps"},
        ).json()
    raid = make_raid()
    for name, role in [("Tizona Vega", "tank"), ("Ausente Sol", "dps")]:
        character = ids[name]
        client.put(
            f"/api/raids/{raid['id']}/signups/{character['player_id']}",
            json={"status": "yes", "character_id": character["id"], "role": role},
        )
    return f"/api/raids/{raid['id']}", {name: item["id"] for name, item in ids.items()}


def test_preview_and_apply(client, answer, group):
    url, ids = group
    answer["fights"] = [
        fight(3491, 40, [1, 3]),
        fight(3484, 50, [1, 2, 3, 9], left=30.5),
        fight(3484, 60, [1, 2, 3]),
        fight(3485, 70, [1, 2, 3], left=60),
        fight(3485, 80, [1, 2, 3], left=18.2),
        fight(3337, 200, [1, 9]),  # a boss from Hyjal in the same log
    ]
    preview = client.post(f"{url}/log/preview", json={"url": URL})
    assert preview.status_code == 200, preview.text
    preview = preview.json()
    kill = {"kill_seconds": 300, "best_percent": None}
    assert preview["bosses"] == [
        {"boss": "Chillhowl", "wipes": 0, **kill},
        {"boss": "Amethrax", "wipes": 1, **kill},
        {"boss": "Ravus and Darlissa", "wipes": 2, "kill_seconds": None, "best_percent": 18.2},
    ]
    assert preview["seconds"] == 45 * 60  # from minute 40 to minute 85
    assert set(preview["character_ids"]) == {ids["Tizona Vega"], ids["Brumal"]}
    assert preview["absent_character_ids"] == [ids["Ausente Sol"]]
    assert preview["outsiders"] == [{"name": "Someone Else", "wow_class": "priest"}]
    assert client.get(url).json()["kills"] == []  # nothing saved yet

    body = {
        "url": URL,
        "bosses": preview["bosses"],
        "seconds": preview["seconds"],
        "character_ids": preview["character_ids"],
        "remove_character_ids": preview["absent_character_ids"],
        "guests": [{"name": "Someone Else", "role": "dps", "wow_class": "priest"}],
    }
    raid = client.post(f"{url}/log/apply", json=body).json()
    assert raid["kills"] == ["Amethrax", "Chillhowl"]
    assert raid["log_url"] == URL
    assert raid["log_seconds"] == 45 * 60
    assert {log["boss"]: log["wipes"] for log in raid["boss_logs"]} == {
        "Chillhowl": 0,
        "Amethrax": 1,
        "Ravus and Darlissa": 2,
    }
    roles = {signup["character_id"]: signup["role"] for signup in raid["signups"]}
    assert roles == {ids["Tizona Vega"]: "tank", ids["Brumal"]: "dps"}  # the tank stays a tank
    assert [guest["name"] for guest in raid["guests"]] == ["Someone Else"]
    # Reading it again does not offer the same guest twice
    assert client.post(f"{url}/log/preview", json={"url": URL}).json()["outsiders"] == []
    # Applying it again changes nothing, and removing the link removes what came from it
    body["guests"] = []
    assert len(client.post(f"{url}/log/apply", json=body).json()["boss_logs"]) == 3
    raid = client.patch(url, json={"log_url": None}).json()
    assert (raid["boss_logs"], raid["log_seconds"]) == ([], None)
    assert raid["kills"] == ["Amethrax", "Chillhowl"]


@pytest.mark.parametrize(
    ("fights", "message"),
    [
        ([fight(3337, 40, [1])], "The log has no bosses of this raid"),
        ([], "The log has no bosses of this raid"),
        ([fight(3491, 3 * 24 * 60, [1])], "The log is from another day"),
    ],
)
def test_wrong_logs_are_explained(client, answer, group, fights, message):
    answer["fights"] = fights
    response = client.post(f"{group[0]}/log/preview", json={"url": URL})
    assert (response.status_code, response.json()["detail"]) == (422, message)


def test_private_report(client, answer, group):
    answer["report"] = False
    response = client.post(f"{group[0]}/log/preview", json={"url": URL})
    assert response.json()["detail"] == "The report does not exist or is private"


def test_warcraft_logs_down(client, answer, group):
    answer["status"] = 500
    response = client.post(f"{group[0]}/log/preview", json={"url": URL})
    assert (response.status_code, response.json()["detail"]) == (
        422,
        "Warcraft Logs is not answering",
    )


def test_only_the_code_of_the_link_is_used(answer):
    fetch_fights("https://www.warcraftlogs.com/reports/aBcDeFgH12345678#fight=last")
    assert answer["queries"][0].url.host == "forever.warcraftlogs.com"
    with pytest.raises(LogError):
        fetch_fights("https://forever.warcraftlogs.com/zone/rankings/1")


def test_not_configured(client, group, monkeypatch):
    monkeypatch.setattr("raid_calendar.core.config.settings.wcl_client_id", None)
    assert client.get("/api/meta").json()["can_read_logs"] is False
    assert client.post(f"{group[0]}/log/preview", json={"url": URL}).status_code == 503


def test_progress(client, make_raid):
    first, second = make_raid("2026-12-19T21:30"), make_raid("2026-12-26T21:30")
    client.put(f"/api/raids/{second['id']}/kills", json={"bosses": ["Chillhowl", "Amethrax"]})
    client.put(f"/api/raids/{first['id']}/kills", json={"bosses": ["Chillhowl"]})
    body = {
        "url": URL,
        "seconds": 600,
        "character_ids": [],
        "bosses": [{"boss": "Chillhowl", "wipes": 0, "kill_seconds": 252}],
    }
    assert client.post(f"/api/raids/{second['id']}/log/apply", json=body).status_code == 200

    barrow = client.get("/api/progress").json()[0]
    bosses = {entry["boss"]: entry for entry in barrow["bosses"]}
    assert barrow["instance"] == "barrow_deeps"
    assert bosses["Chillhowl"]["kills"] == 2
    assert bosses["Chillhowl"]["first_raid_id"] == first["id"]
    assert bosses["Chillhowl"]["best_seconds"] == 252
    assert bosses["Amethrax"]["first_raid_id"] == second["id"]
    assert bosses["Umbrinoth"]["kills"] == 0


def test_apply_rejects_bosses_from_another_raid(client, make_raid):
    body = {
        "url": URL,
        "seconds": 1,
        "character_ids": [],
        "bosses": [{"boss": "Bandalar", "wipes": 3}],
    }
    url = f"/api/raids/{make_raid()['id']}/log/apply"
    assert client.post(url, json=body).status_code == 422
