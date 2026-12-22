import json
from datetime import UTC, datetime

import pytest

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
