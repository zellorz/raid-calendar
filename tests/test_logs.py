from datetime import UTC, datetime

import httpx
import pytest

from raid_calendar.services import warcraft_logs
from raid_calendar.services.warcraft_logs import LogError, fetch_kills

URL = "https://forever.warcraftlogs.com/reports/aBcDeFgH12345678?fight=3"
REPORT_START = datetime(2026, 12, 26, 20, 0, tzinfo=UTC)  # half an hour before the raid
MINUTE = 60_000

ACTORS = [
    {"id": 1, "name": "Tizona Vega", "subType": "Druid"},
    {"id": 2, "name": "Brumal Rey", "subType": "Druid"},
    {"id": 3, "name": "Someone Else", "subType": "Priest"},
    {"id": 9, "name": "Just Passing", "subType": "Unknown"},
]


def fight(encounter: int, minute: int, players: list[int]) -> dict:
    return {"encounterID": encounter, "startTime": minute * MINUTE, "friendlyPlayers": players}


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
        fight(3484, 60, [1, 2, 3]),
        fight(3337, 90, [1, 9]),  # a boss from Hyjal in the same log
    ]
    preview = client.post(f"{url}/log/preview", json={"url": URL})
    assert preview.status_code == 200, preview.text
    preview = preview.json()
    assert preview["bosses"] == ["Chillhowl", "Amethrax"]
    assert set(preview["character_ids"]) == {ids["Tizona Vega"], ids["Brumal"]}
    assert preview["absent_character_ids"] == [ids["Ausente Sol"]]
    assert preview["outsiders"] == [{"name": "Someone Else", "wow_class": "priest"}]
    assert client.get(url).json()["kills"] == []  # nothing saved yet

    body = {
        "url": URL,
        "bosses": preview["bosses"],
        "character_ids": preview["character_ids"],
        "remove_character_ids": preview["absent_character_ids"],
        "guests": [{"name": "Someone Else", "role": "dps", "wow_class": "priest"}],
    }
    raid = client.post(f"{url}/log/apply", json=body).json()
    assert raid["kills"] == ["Amethrax", "Chillhowl"]
    assert raid["log_url"] == URL
    roles = {signup["character_id"]: signup["role"] for signup in raid["signups"]}
    assert roles == {ids["Tizona Vega"]: "tank", ids["Brumal"]: "dps"}  # the tank stays a tank
    assert [guest["name"] for guest in raid["guests"]] == ["Someone Else"]
    # Reading it again does not offer the same guest twice
    assert client.post(f"{url}/log/preview", json={"url": URL}).json()["outsiders"] == []


@pytest.mark.parametrize(
    ("fights", "message"),
    [
        ([fight(3337, 40, [1])], "The log has no kills of this raid"),
        ([], "The log has no kills of this raid"),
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
    fetch_kills("https://www.warcraftlogs.com/reports/aBcDeFgH12345678#fight=last")
    assert answer["queries"][0].url.host == "forever.warcraftlogs.com"
    with pytest.raises(LogError):
        fetch_kills("https://forever.warcraftlogs.com/zone/rankings/1")


def test_not_configured(client, group, monkeypatch):
    monkeypatch.setattr("raid_calendar.core.config.settings.wcl_client_id", None)
    assert client.get("/api/meta").json()["can_read_logs"] is False
    assert client.post(f"{group[0]}/log/preview", json={"url": URL}).status_code == 503
