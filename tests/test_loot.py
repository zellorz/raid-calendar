import json
from datetime import UTC, datetime

import pytest

from raid_calendar.services import blizzard, items

LINK = "|cffa335ee|Hitem:250001::::::::60:::::|h[Example Helm]|h|r"


def award(checksum: str, day: int = 26, hour: int = 22, **extra) -> dict:
    moment = datetime(2026, 12, day, hour, tzinfo=UTC)
    return {
        "checksum": checksum,
        "itemID": 250001,
        "itemLink": LINK,
        "awardedTo": "Tizona",
        "timestamp": int(moment.timestamp()),
        "OS": False,
        "Rolls": [],  # Gargul sends many more fields: they are ignored
        **extra,
    }


@pytest.fixture
def raid_url(make_raid):
    return f"/api/raids/{make_raid('2026-12-26T21:30')['id']}"


def send(client, raid_url, awards):
    return client.post(f"{raid_url}/loot/gargul", json={"export": json.dumps(awards)})


def test_import_keeps_only_this_raid_and_skips_repeated(client, raid_url):
    awards = [award("a"), award("b", awardedTo="||de||", OS=True), award("old", day=19)]
    assert send(client, raid_url, awards).json() == {
        "added": 2,
        "already_there": 0,
        "outside_raid": 1,
    }
    assert send(client, raid_url, awards).json()["added"] == 0

    loot = client.get(raid_url).json()["loot"]
    assert [item["item_name"] for item in loot] == ["Example Helm", "Example Helm"]
    assert {item["awarded_to"] for item in loot} == {"Tizona", None}

    assert client.delete(f"{raid_url}/loot").json()["loot"] == []


def test_item_id_from_link_and_missing_checksum(client, raid_url):
    old = award("x")
    del old["checksum"], old["itemID"]
    assert send(client, raid_url, [old]).json()["added"] == 1
    assert send(client, raid_url, [old]).json()["already_there"] == 1
    assert client.get(raid_url).json()["loot"][0]["item_id"] == 250001


@pytest.mark.parametrize("text", ["", "dateTime,character", '{"a": 1}', '[{"itemID": 1}]', "[1]"])
def test_bad_exports_are_explained(client, raid_url, text):
    response = client.post(f"{raid_url}/loot/gargul", json={"export": text})
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


def test_how_the_items_are(client, raid_url, monkeypatch):
    asked = []
    white = {"r": 255, "g": 255, "b": 255}
    armor = {"display_string": "73 Armor", "color": white}
    hat = {
        "id": 250001,
        "name": "Example Helm",
        "level": 66,
        "quality": {"type": "EPIC"},
        "preview_item": {
            "name": "Example Helm",
            "quality": {"type": "EPIC"},
            "item_subclass": {"name": "Cloth"},
            "inventory_type": {"name": "Head"},
            "armor": {"display": armor},
            "stats": [{"is_equip_bonus": True, "display": {"display_string": "+33 Spell Power"}}],
            "spells": [{"description": "Equip: It shines."}],
        },
    }
    # A recipe, without any preview
    recipe = {
        "id": 250002,
        "name": "Pattern: Hat",
        "level": 60,
        "quality": {"type": "RARE"},
        "item_subclass": {"name": "Tailoring"},
        "inventory_type": {"name": "Non-equippable"},
    }

    def answer(_, path, namespace):
        asked.append(path)
        if "media" in path:
            return {"assets": [{"key": "icon", "value": "https://example.com/hat.jpg"}]}
        return {"250001": hat, "250002": recipe}.get(path.rsplit("/", 1)[1])

    monkeypatch.setattr(blizzard, "_get", answer)
    monkeypatch.setattr(items, "_failed", {})
    known = next(iter(items.KNOWN))
    ids = (250001, 250001, 250002, 250003, known)
    awards = [award(f"a{n}", itemID=item_id) for n, item_id in enumerate(ids)]
    send(client, raid_url, awards)
    found = {item["id"]: item for item in client.get(f"{raid_url}/items").json()}
    assert found[250001] == {
        "id": 250001,
        "name": "Example Helm",
        "quality": 4,
        "level": 66,
        "slot": "Head",
        "kind": "Cloth",
        "icon": "https://example.com/hat.jpg",
        "stats": ["73 Armor"],
        "bonuses": ["+33 Spell Power"],
        "effects": ["Equip: It shines."],
    }
    assert (found[250002]["slot"], found[250002]["kind"]) == ("", "Tailoring")
    assert known in found
    assert 250003 not in found  # nobody knows it
    # Only once for each, also for the one that failed
    asked.clear()
    assert len(client.get(f"{raid_url}/items").json()) == 3
    assert not [path for path in asked if "25000" in path]
