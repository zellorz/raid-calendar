import json
from datetime import UTC, datetime

import httpx
import pytest

from raid_calendar.core.instances import INSTANCES
from raid_calendar.services import blizzard
from raid_calendar.services.bosses import LOOT

URL = "/api/bosses/barrow_deeps/Chillhowl"
KNUCKLES = 278555  # without an icon in our list


@pytest.fixture(autouse=True)
def asked(monkeypatch):
    """A Blizzard that has the icon of every item."""
    paths = []

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/token":
            return httpx.Response(200, json={"access_token": "t"})
        paths.append(request.url.path)
        return httpx.Response(
            200, json={"level": 66, "assets": [{"key": "icon", "value": "x.jpg"}]}
        )

    original = httpx.Client
    monkeypatch.setattr(
        blizzard.httpx,
        "Client",
        lambda **options: original(transport=httpx.MockTransport(handle), **options),
    )
    monkeypatch.setattr(blizzard, "_token", None)
    return paths


def test_every_boss_has_loot():
    assert {boss for info in INSTANCES.values() for boss in info.bosses} == set(LOOT)


def test_loot_with_icons_asked_only_once(client, asked):
    items = {item["id"]: item for item in client.get(URL).json()["loot"]}
    assert len(items) == 10
    assert items[KNUCKLES]["icon"] == "x.jpg"
    assert items[278611]["icon"].endswith(".jpg") and items[278611]["slot"] == "Legs"
    # The same words as in the sheet of a character, which come from Blizzard
    assert items[278611]["stats"][0].endswith(" Armor")
    assert "+1% Hit" in {bonus for item in items.values() for bonus in item["bonuses"]}
    count = len(asked)
    client.get(URL)
    assert len(asked) == count > 0


def test_history_and_who_got_the_loot(client, make_raid):
    raid = make_raid()
    make_raid("2026-12-27T21:30")  # nothing happened there
    client.put(f"/api/raids/{raid['id']}/kills", json={"bosses": ["Chillhowl"]})
    award = {
        "checksum": "a",
        "itemID": KNUCKLES,
        "itemLink": f"|cffa335ee|Hitem:{KNUCKLES}::::::::60:::::|h[Deepscar Knucklebreaker]|h|r",
        "awardedTo": "Tizona",
        "timestamp": int(datetime(2026, 12, 26, 22, tzinfo=UTC).timestamp()),
        "OS": False,
    }
    client.post(f"/api/raids/{raid['id']}/loot/gargul", json={"export": json.dumps([award])})

    boss = client.get(URL).json()
    assert [(r["raid_id"], r["is_dead"], r["wipes"]) for r in boss["raids"]] == [
        (raid["id"], True, None)
    ]
    won = next(item for item in boss["loot"] if item["id"] == KNUCKLES)["awards"]
    assert [(a["awarded_to"], a["raid_id"]) for a in won] == [("Tizona", raid["id"])]


def test_unknown_boss(client):
    assert client.get("/api/bosses/barrow_deeps/Onyxia").status_code == 404
