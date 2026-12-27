"""The synchronization with Discord, against a fake Raid-Helper that keeps its events in memory."""

import itertools
import time
from datetime import UTC, datetime, timedelta

import pytest

from raid_calendar.core.config import settings
from raid_calendar.core.weeks import night_end
from raid_calendar.models import Raid, Role, Spot, WowClass
from raid_calendar.models import raid as raid_model
from raid_calendar.models.specs import SPECS, spec_for, spec_of
from raid_calendar.services import discord as discord_api
from raid_calendar.services import raid_helper
from raid_calendar.services.discord import DiscordError, TooManyChangesError
from raid_calendar.services.raid_helper import RaidHelperError, to_answer

ME = "100000000000000001"
OTHER = "100000000000000002"


class FakeRaidHelper:
    def __init__(self) -> None:
        self.events: dict[str, dict] = {}
        self.ids = itertools.count(394094678)
        self.changes: list[tuple[str, str]] = []
        self.channels: dict[str, dict] = {}

    def ask_discord(self, method: str, path: str, body=None) -> dict | None:
        """The part of Discord: only channels."""
        if method != "GET":
            self.changes.append((method, path))
        parts = path.strip("/").split("/")
        if parts[0] == "guilds" and method == "POST":
            channel_id = str(next(self.ids))
            self.channels[channel_id] = {"id": channel_id, "position": 0, **body}
            return dict(self.channels[channel_id])
        if parts[0] == "guilds":
            for place in body:
                self.channels[place["id"]].update(place)
            return {}
        if method == "DELETE":
            return self.channels.pop(parts[1], None)
        channel = self.channels.get(parts[1])
        if channel and body:
            channel.update(body)
        return channel and dict(channel)

    def channel_names(self, category: str) -> list[str]:
        """As they show in Discord."""
        found = [c for c in self.channels.values() if c["parent_id"] == category]
        return [c["name"] for c in sorted(found, key=lambda c: (c["position"], int(c["id"])))]

    def ask(self, method: str, path: str, body: dict | None = None) -> dict | None:
        if method != "GET":
            self.changes.append((method, path))
        parts = path.strip("/").split("/")
        if parts[0] == "servers":
            assert parts[3] in self.channels
            event_id = str(next(self.ids))
            self.events[event_id] = {"id": event_id, "signUps": [], **body}
            return {"event": self.events[event_id]}
        event = self.events.get(parts[1])
        if event is None:
            return None
        if len(parts) == 2 and method == "PATCH":
            event.update(body)
        elif len(parts) == 2 and method == "DELETE":
            del self.events[parts[1]]
        elif method == "POST":
            self.answer(event, **body)
        elif method == "DELETE":
            event["signUps"] = [s for s in event["signUps"] if str(s["id"]) != parts[3]]
        return event if method == "GET" else {"event": event}

    def answer(self, event, className, specName=None, userId=None, isFake=False, name="Lorz"):
        assert userId or isFake
        event["signUps"] = [s for s in event["signUps"] if not userId or s["userId"] != userId]
        event["signUps"].append(
            {
                "id": next(self.ids),
                "userId": userId,
                "name": name,
                "className": className,
                "specName": specName,
                "entryTime": int(time.time()) + 1,
            }
        )

    @property
    def event(self) -> dict:
        return next(iter(self.events.values()))

    def names(self) -> dict[str, tuple[str, str | None]]:
        return {s["name"]: (s["className"], s["specName"]) for s in self.event["signUps"]}


@pytest.fixture
def discord(monkeypatch):
    fake = FakeRaidHelper()
    monkeypatch.setattr(raid_helper, "ask", fake.ask)
    monkeypatch.setattr(discord_api, "ask", fake.ask_discord)
    monkeypatch.setattr(raid_helper, "SETTLE", 0)
    monkeypatch.setattr(raid_helper, "_announced", {})
    for name in ("raid_helper_key", "discord_server_id", "discord_bot_token"):
        monkeypatch.setattr(settings, name, "1")
    for size in ("10", "20", "40"):
        monkeypatch.setattr(settings, f"discord_category_{size}", size)
    monkeypatch.setattr(settings, "discord_user_id", ME)
    monkeypatch.setattr(settings, "site_url", "https://raids.example.com")
    return fake


@pytest.fixture
def raid(client, db, discord, make_raid):
    """A raid with its event. Calling it synchronizes and returns how the raid is now."""
    raid_id = make_raid("2099-12-26T21:30")["id"]

    def sync() -> dict:
        db.expire_all()
        raid_helper.sync_raid(db, db.get(Raid, raid_id))
        return client.get(f"/api/raids/{raid_id}").json()

    sync.url = f"/api/raids/{raid_id}"
    sync()
    return sync


@pytest.fixture
def connected(client, admin, make_player):
    player, character = make_player("Pau", role="healer")
    client.put(f"/api/players/{player['id']}/discord", json={"discord_id": ME}, headers=admin)
    return player, character


def answers(raid: dict) -> list[tuple]:
    return [(s["player_id"], s["status"], s["role"]) for s in raid["signups"]]


def test_event_follows_the_raid(client, admin, discord, raid):
    assert discord.event["title"] == "Barrow Deeps"
    assert discord.event["leaderId"] == ME
    assert discord.event["description"] == f"https://raids.example.com{raid.url[4:]}".replace(
        "/raids/", "/raid/"
    )
    client.patch(raid.url, json={"notes": "Traed pociones", "starts_at": "2099-12-26T22:00"})
    assert raid()["discord_url"].endswith(discord.event["id"])
    assert discord.event["description"].startswith("Traed pociones")
    assert discord.event["startTime"] == int(discord.event["date"]) + 1800

    # With nothing new, nothing is sent
    changes = len(discord.changes)
    raid()
    assert len(discord.changes) == changes


def test_answers_go_both_ways(client, discord, raid, connected):
    player, character = connected
    url = f"{raid.url}/signups/{player['id']}"
    client.put(url, json={"status": "yes", "character_id": character["id"]})
    raid()
    assert discord.names() == {"Pau": ("Healer", "Restoration")}

    discord.answer(discord.event, userId=ME, className="Melee", specName="Feral")
    assert answers(raid()) == [(player["id"], "yes", "dps")]
    discord.answer(discord.event, userId=ME, className="Tentative", specName="Feral")
    assert answers(raid()) == [(player["id"], "maybe", "dps")]

    client.put(url, json={"status": "no"})
    raid()
    assert discord.names() == {"Pau": ("Absence", None)}
    changes = len(discord.changes)
    raid()
    assert len(discord.changes) == changes


def test_removing_goes_both_ways(client, discord, raid, connected):
    player, character = connected
    url = f"{raid.url}/signups/{player['id']}"
    client.put(url, json={"status": "yes", "character_id": character["id"]})
    raid()
    discord.event["signUps"] = []
    assert answers(raid()) == []

    client.put(url, json={"status": "yes", "character_id": character["id"]})
    raid()
    client.delete(url)
    raid()
    assert discord.names() == {}


def test_flex_is_kept(client, discord, raid, connected):
    player, character = connected
    body = {"status": "yes", "character_id": character["id"], "role": "flex"}
    client.put(f"{raid.url}/signups/{player['id']}", json=body)
    raid()
    assert answers(raid()) == [(player["id"], "yes", "flex")]


def test_people_without_discord_go_by_name(client, admin, discord, raid, make_player):
    player, character = make_player("Marc", role="tank")
    client.put(
        f"{raid.url}/signups/{player['id']}",
        json={"status": "yes", "character_id": character["id"]},
    )
    guest = {"name": "Alguien Lejos", "role": "dps", "wow_class": "mage"}
    guest_id = client.post(f"{raid.url}/guests", json=guest).json()["guests"][0]["id"]
    assert raid()["discord_answers"] == []  # we already have them
    assert discord.names() == {
        "Marc": ("Tank", "Guardian"),
        "Alguien Lejos": ("Ranged", "Frost"),
    }

    client.put(f"{raid.url}/guests/{guest_id}", json=guest | {"name": "Otro"})
    raid()
    assert set(discord.names()) == {"Marc", "Otro"}
    client.delete(f"{raid.url}/guests/{guest_id}")
    raid()
    assert set(discord.names()) == {"Marc"}

    # Once connected, it is the real person who is there
    client.put(f"/api/players/{player['id']}/discord", json={"discord_id": ME}, headers=admin)
    raid()
    assert [signup["userId"] for signup in discord.event["signUps"]] == [ME]


def test_unknown_people_show_until_they_connect(client, admin, discord, raid, make_player):
    player, _ = make_player("Rita")
    discord.answer(discord.event, userId=OTHER, className="Healer", specName="Holy1", name="Ritz")
    shown = {"name": "Ritz", "status": "yes", "spot": "healer", "wow_class": "paladin"}
    (found,) = raid()["discord_answers"]
    assert {key: found[key] for key in shown} == shown
    assert client.get("/api/discord/users", headers=admin).json() == [{"id": OTHER, "name": "Ritz"}]

    client.put(f"/api/players/{player['id']}/discord", json={"discord_id": OTHER}, headers=admin)
    assert client.get("/api/discord/users", headers=admin).json() == []
    result = raid()
    assert result["discord_answers"] == []
    assert answers(result) == [(player["id"], "yes", "healer")]


def test_someone_without_characters_only_shows(client, admin, discord, raid):
    player = client.post("/api/players", json={"name": "Nuevo", "device_id": "x" * 16}).json()
    client.put(f"/api/players/{player['id']}/discord", json={"discord_id": OTHER}, headers=admin)
    discord.answer(discord.event, userId=OTHER, className="Tank", specName="Protection")
    for _ in range(2):
        result = raid()
        assert answers(result) == []
        assert len(result["discord_answers"]) == 1
    assert len(discord.event["signUps"]) == 1  # and their answer in Discord stays


def test_one_discord_per_player(client, admin, connected, make_player):
    other, _ = make_player("Laia")
    url = f"/api/players/{other['id']}/discord"
    assert client.put(url, json={"discord_id": ME}, headers=admin).status_code == 409
    assert client.put(url, json={"discord_id": "Lorz"}, headers=admin).status_code == 422
    assert client.put(url, json={"discord_id": None}, headers=admin).status_code == 200
    assert client.put(url, json={"discord_id": None}).status_code == 403


def test_what_is_deleted_in_discord_comes_back(client, discord, raid, connected):
    player, character = connected
    body = {"status": "yes", "character_id": character["id"]}
    client.put(f"{raid.url}/signups/{player['id']}", json=body)
    raid()
    first = discord.event["id"]

    discord.events.clear()
    raid()
    assert discord.events == {}  # it was created a moment ago: something could be wrong
    raid_helper._announced.clear()
    assert answers(raid()) == [(player["id"], "yes", "healer")]
    assert discord.event["id"] != first
    assert set(discord.names()) == {"Pau"}

    discord.channels.clear()
    raid_helper._announced.clear()
    result = raid()
    assert answers(result) == [(player["id"], "yes", "healer")]
    [channel] = discord.channels
    assert len(discord.events) == 1
    assert result["discord_url"].endswith(f"/{channel}/{discord.event['id']}")
    assert set(discord.names()) == {"Pau"}


def test_channel_follows_the_raid(client, admin, db, discord, raid, monkeypatch):
    assert discord.channel_names("10") == ["sab-26-dic-21h30"]
    client.patch(raid.url, json={"starts_at": "2099-12-25T22:00"})
    raid()
    assert discord.channel_names("10") == ["vie-25-dic-22h"]

    # Discord makes us wait to rename: the rest goes on, and the name changes later
    def busy(method, path, body=None):
        if method == "PATCH":
            raise TooManyChangesError
        return discord.ask_discord(method, path, body)

    client.patch(raid.url, json={"starts_at": "2099-12-25T23:00"})
    monkeypatch.setattr(discord_api, "ask", busy)
    raid()
    assert discord.event["startTime"] == int(discord.event["date"]) - 81_000
    assert discord.channel_names("10") == ["vie-25-dic-22h"]
    monkeypatch.setattr(discord_api, "ask", discord.ask_discord)
    raid()
    assert discord.channel_names("10") == ["vie-25-dic-23h"]

    assert client.delete(raid.url, headers=admin).status_code == 204
    assert (discord.channels, discord.events) == ({}, {})


def test_channels_are_in_order_in_their_category(db, discord, make_raid):
    make_raid("2099-12-20T21:30")
    make_raid("2099-12-18T22:00")
    make_raid("2099-12-19T00:15")
    make_raid("2099-12-19T21:30", "hyjal_summit")
    make_raid("2099-12-19T21:30", "onyxias_lair")
    raid_helper.sync_upcoming(db)
    assert discord.channel_names("10") == ["vie-18-dic-22h", "sab-19-dic-0h15", "dom-20-dic-21h30"]
    assert discord.channel_names("20") == discord.channel_names("40") == ["sab-19-dic-21h30"]
    changes = len(discord.changes)
    raid_helper.sync_upcoming(db)
    assert len(discord.changes) == changes


def test_a_channel_we_cannot_see_is_not_deleted(discord, raid, monkeypatch):
    raid_helper._announced.clear()

    def forbidden(method, path, body=None):
        raise DiscordError("403")

    monkeypatch.setattr(discord_api, "ask", forbidden)
    with pytest.raises(DiscordError):
        raid()
    assert len(discord.channels) == 1


def test_one_raid_that_fails_does_not_stop_the_others(db, discord, make_raid, monkeypatch):
    make_raid("2099-12-18T21:30", "hyjal_summit")
    make_raid("2099-12-19T21:30")

    def full(method, path, body=None):
        if body and body.get("parent_id") == "20":
            raise DiscordError("400: the category is full")
        return discord.ask_discord(method, path, body)

    monkeypatch.setattr(discord_api, "ask", full)
    with pytest.raises(DiscordError):
        raid_helper.sync_upcoming(db)
    assert discord.channel_names("10") == ["sab-19-dic-21h30"]


def test_channels_go_after_two_days(client, db, discord, make_player, make_raid, admin):
    """And the raids that nobody did stop showing."""
    client.headers.update(admin)  # weeks that have passed
    player, character = make_player("Pau")
    raids = [make_raid(f"2099-12-{day}T21:30") for day in (17, 18, 19)]
    for item in raids:
        body = {"status": "yes", "character_id": character["id"]}
        client.put(f"/api/raids/{item['id']}/signups/{player['id']}", json=body)
    raid_helper.sync_upcoming(db)
    now = datetime.now(UTC)
    for item, hours in zip(raids, (100, 49, 23), strict=True):
        db.get(Raid, item["id"]).starts_at = now - timedelta(hours=hours)
    db.commit()
    done, skipped, recent = [f"/api/raids/{item['id']}" for item in raids]
    client.put(f"{done}/kills", json={"bosses": ["Chillhowl"]})

    raid_helper.clean_up(db)
    db.expire_all()
    assert len(discord.channels) == len(discord.events) == 1
    assert client.get(done).json()["discord_url"] is None
    assert client.get(recent).json()["discord_url"]
    shown = [client.get(url).json()["was_skipped"] for url in (done, skipped, recent)]
    assert shown == [False, True, False]
    stats = client.get(f"/api/characters/{character['id']}/raids").json()
    assert stats == {"raids": 1, "bosses": 1}

    raid_helper.sync_upcoming(db)  # and they don't come back
    assert len(discord.channels) == 1


def test_the_other_dates_go_when_the_night_ends(client, db, discord, make_raid, monkeypatch):
    monkeypatch.setattr(raid_model, "FORGOTTEN_AFTER", timedelta(days=2))
    raids = [make_raid(f"2099-12-{day}T21:30") for day in (17, 18, 19)]
    raid_helper.sync_upcoming(db)
    end = night_end(datetime.now(UTC)) - timedelta(days=1)  # of the last night
    moments = (end - timedelta(hours=8), end - timedelta(hours=5), end)  # the last, a new night
    for item, moment in zip(raids, moments, strict=True):
        db.get(Raid, item["id"]).starts_at = moment
    db.commit()
    done, other, next_night = [f"/api/raids/{item['id']}" for item in raids]
    assert client.get(other).json()["was_skipped"] is False  # maybe its log is still to come
    raid_helper.clean_up(db)
    assert len(discord.channels) == 3

    client.put(f"{done}/kills", json={"bosses": ["Chillhowl"]})
    db.expire_all()
    shown = [client.get(url).json()["was_skipped"] for url in (done, other, next_night)]
    assert shown == [False, True, False]
    raid_helper.clean_up(db)
    assert len(discord.channels) == 2  # the one of the raid stays for two days


def test_an_error_removes_nobody(client, db, discord, raid, connected, monkeypatch):
    player, character = connected
    body = {"status": "yes", "character_id": character["id"]}
    client.put(f"{raid.url}/signups/{player['id']}", json=body)
    raid()
    monkeypatch.setattr(raid_helper, "ask", lambda *args: {"status": "failed"})
    with pytest.raises(RaidHelperError):
        raid()
    assert len(client.get(raid.url).json()["signups"]) == 1


def test_every_spec_comes_back_the_same():
    for wow_class, spot, spec in SPECS:
        answer = to_answer(spot.title(), spec)
        assert (answer.spot, answer.wow_class, answer.spec) == (spot, wow_class, spec)
        assert spec_for(wow_class, spot, spec.rstrip("1")) == spec
    # As Blizzard writes them
    assert spec_of(WowClass.PRIEST, Role.DPS, "Shadow Magic") == "Shadow"
    assert spec_of(WowClass.HUNTER, Role.DPS, "Beast Mastery") == "Beastmastery"
    assert spec_of(WowClass.SHAMAN, Role.TANK) == spec_for(None, Spot.TANK) == "Protection"


@pytest.mark.parametrize(("button", "status"), [("Late", "late"), ("Bench", "bench")])
def test_every_button_goes_both_ways(client, discord, raid, connected, button, status):
    player, _ = connected
    discord.answer(discord.event, userId=ME, className=button, specName="Restoration")
    assert answers(raid()) == [(player["id"], status, "healer")]
    client.put(f"{raid.url}/signups/{player['id']}", json={"status": "yes", "spot": "ranged"})
    assert raid()["signups"][0]["spot"] == "ranged"
    assert discord.names() == {"Pau": ("Ranged", "Balance")}
    client.put(f"{raid.url}/signups/{player['id']}", json={"status": status})
    raid()
    assert discord.names() == {"Pau": (button, None)}


def test_a_place_that_is_not_for_them(client, discord, raid, connected):
    """Discord lets a druid be a warrior. We keep what they said, and tell it."""
    discord.answer(discord.event, userId=ME, className="Tank", specName="Protection")
    for _ in range(2):
        (signup,) = raid()["signups"]
        assert (signup["spot"], signup["is_odd"]) == ("tank", False)  # druids are tanks too
    discord.answer(discord.event, userId=ME, className="Ranged", specName="Fire")
    changes = len(discord.changes)
    assert raid()["signups"][0]["spot"] == "ranged"
    assert len(discord.changes) == changes


def test_discord_cannot_touch_past_raids(client, db, discord, make_player, make_raid):
    past, logged, future = (
        make_raid("2026-12-19T21:30"),
        make_raid("2099-12-19T21:30"),
        make_raid("2099-12-20T21:30"),
    )
    url = "https://forever.warcraftlogs.com/reports/abcdefgh12345678"
    client.patch(f"/api/raids/{logged['id']}", json={"log_url": url})
    raid_helper.sync_upcoming(db)
    assert len(discord.events) == 1
    with_event = [r for r in (past, logged, future) if db.get(Raid, r["id"]).discord_event_id]
    assert with_event == [future]


def test_retired_dates_leave_discord_and_can_come_back(client, admin, db, discord):
    body = {"instance": "onyxias_lair", "dates": ["2099-12-25T21:30", "2099-12-26T21:30"]}
    done, other = client.post("/api/raids", json=body).json()
    raid_helper.sync_upcoming(db)
    client.put(f"/api/raids/{done['id']}/kills", json={"bosses": ["Onyxia"]})
    raid_helper.clean_up(db)
    raid_helper.sync_upcoming(db)
    assert discord.channel_names("40") == ["vie-25-dic-21h30"]
    client.post(f"/api/raids/{other['id']}/restore", headers=admin)
    raid_helper.sync_upcoming(db)
    assert discord.channel_names("40") == ["vie-25-dic-21h30", "sab-26-dic-21h30"]


def test_the_title_fits_in_big_letters(client, db, discord, raid):
    """More than 19 characters and Raid-Helper writes it with normal letters."""
    body = {"dates": ["2099-12-27T21:30"], "bosses": ["Chillhowl"]}
    client.post(f"{raid.url}/continue", json=body)
    raid_helper.sync_upcoming(db)
    titles = [event["title"] for event in discord.events.values()]
    assert "Barrow Deeps part 2" in titles
    assert max(map(len, titles)) <= 19


def test_a_second_part_says_what_is_left(client, db, discord, raid):
    body = {"dates": ["2099-12-27T21:30"], "bosses": ["Chillhowl"]}
    client.post(f"{raid.url}/continue", json=body)
    raid_helper.sync_upcoming(db)

    def text() -> str:
        titles = {event["title"]: event["description"] for event in discord.events.values()}
        assert "bosses" not in titles["Barrow Deeps"]
        return titles["Barrow Deeps part 2"]

    assert "**1/9 bosses**" in text()
    assert "Chillhowl" not in text() and "Amethrax" in text()

    # Correcting the first part changes the events that were already there
    client.put(f"{raid.url}/kills", json={"bosses": ["Chillhowl", "Amethrax"]})
    db.expire_all()
    raid_helper.sync_upcoming(db)
    assert "**2/9 bosses**" in text() and "Amethrax" not in text()


def test_no_from_someone_without_discord(client, discord, raid, make_player):
    player, _ = make_player("Laia")
    client.put(f"{raid.url}/signups/{player['id']}", json={"status": "no"})
    raid()
    assert discord.names() == {"Laia": ("Absence", None)}
