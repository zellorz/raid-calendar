from datetime import UTC, datetime, timedelta
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import select

from raid_calendar.core import weeks
from raid_calendar.core.instances import INSTANCES, Instance
from raid_calendar.models import Character, Guild, LogOwner, Signup, SignupStatus
from raid_calendar.services import blizzard, guild, kills, outings, pictures
from raid_calendar.services.blizzard import BlizzardError
from raid_calendar.services.warcraft_logs import LogFight, LogPlayer

FIRE = {"r": 223, "g": 165, "b": 90, "a": 1.0}
BARROW = {boss: number for number, boss in INSTANCES[Instance.BARROW_DEEPS].encounters.items()}
NIGHT = datetime(2026, 12, 23, 21, tzinfo=UTC)
WEEK = "/api/weeks/2026-12-23"


class FakeClient(pictures.httpx.Client):
    """Whatever is asked, the drawing of the guild."""

    def __init__(self, **options):
        drawing = BytesIO()
        Image.new("RGBA", (20, 20), (200, 200, 200, 255)).save(drawing, "PNG")
        answer = pictures.httpx.Response(200, content=drawing.getvalue())
        super().__init__(transport=pictures.httpx.MockTransport(lambda _: answer))


def member(number: int, name: str, level: int = 60, class_id: int = 8) -> dict:
    first, _, surname = name.partition(" ")
    return {
        "character": {
            "id": number,
            "name": first,
            "surname": surname,
            "level": level,
            "playable_class": {"id": class_id},
        },
        "rank": 4,
    }


ALL = [member(1, "Pim Pam"), member(2, "Ñoño Uno", 34, 11), member(3, "Zas Tras")]


@pytest.fixture
def blizzard_has(monkeypatch, client, admin):
    """What Blizzard answers, and read it as the admin does."""

    def read(members: list[dict], count: int | None = None, status: int = 200) -> dict:
        answers = {
            "/data/wow/guild/test-guild": {
                "name": "Test Guild",
                "member_count": len(members) if count is None else count,
                "created_timestamp": 1793888496000,
                "crest": {
                    "emblem": {"id": 105, "color": {"rgba": FIRE}},
                    "background": {"color": {"rgba": FIRE | {"r": 0}}},
                },
            },
            "/data/wow/guild/test-guild/roster": {"members": members},
            "/data/wow/media/guild-crest/emblem/105": {
                "assets": [{"key": "image", "value": f"{pictures.HOST}emblem_105.png"}]
            },
        }
        monkeypatch.setattr(pictures.httpx, "Client", FakeClient)
        monkeypatch.setattr(blizzard, "_get", lambda _, path, namespace: answers.get(path))
        response = client.post("/api/guild/refresh", headers=admin)
        assert response.status_code == status, response.text
        return response.json()

    return read


def free(client) -> dict:
    page = client.get("/api/guild").json()
    return {c["name"]: c for c in page["characters"] if not c["is_archived"]}


def test_everyone_in_the_guild_is_added(client, blizzard_has, make_player):
    _, mine = make_player("Pau")
    page = blizzard_has(ALL)
    assert page["guild"]["name"] == "Test Guild"
    assert page["guild"]["colors"] == {"emblem": "#dfa55a", "background": "#00a55a"}
    assert page["guild"]["emblem_id"]
    assert page["guild"]["founded_at"].startswith("2026-11-05")
    found = free(client)
    assert len(found) == 3
    assert (found["Ñoño Uno"]["level"], found["Ñoño Uno"]["wow_class"]) == (34, "druid")
    # Twice is the same, and the ones added by hand are not touched
    blizzard_has(ALL)
    assert len(free(client)) == 3
    (player,) = client.get("/api/players").json()
    assert [c["id"] for c in player["characters"]] == [mine["id"]]


def test_one_that_was_added_by_hand(client, blizzard_has, make_player):
    player, _ = make_player("Pau")
    body = {"name": "pim pam", "wow_class": "mage", "role": "healer"}
    mine = client.post(f"/api/players/{player['id']}/characters", json=body).json()
    blizzard_has(ALL)
    assert "Pim Pam" not in free(client)
    (player,) = client.get("/api/players").json()
    found = next(c for c in player["characters"] if c["id"] == mine["id"])
    assert (found["name"], found["in_guild"], found["role"]) == ("Pim Pam", True, "healer")


def test_a_new_name_is_the_same_character(client, blizzard_has):
    blizzard_has(ALL)
    before = free(client)["Pim Pam"]["id"]
    # And someone else has taken the old one
    blizzard_has([member(1, "Otro Nombre"), member(9, "Pim Pam"), *ALL[1:]])
    found = free(client)
    assert found["Otro Nombre"]["id"] == before
    assert found["Pim Pam"]["id"] != before


def test_leaving_the_guild(client, blizzard_has, make_player):
    player, _ = make_player("Pau")
    blizzard_has(ALL)
    ids = {name: c["id"] for name, c in free(client).items()}
    client.put(f"/api/characters/{ids['Zas Tras']}/player", json={"player_id": player["id"]})
    blizzard_has(ALL[1:2])
    assert list(free(client)) == ["Ñoño Uno"]
    (player,) = client.get("/api/players").json()
    mine = next(c for c in player["characters"] if c["name"] == "Zas Tras")
    assert (mine["in_guild"], mine["is_archived"]) == (False, False)
    blizzard_has(ALL)  # it comes back, with its history
    assert free(client)["Pim Pam"]["id"] == ids["Pim Pam"]


def test_half_an_answer_changes_nothing(client, blizzard_has):
    blizzard_has(ALL)
    blizzard_has(ALL[:1], count=3, status=502)
    blizzard_has([], count=0, status=502)
    assert len(free(client)) == 3


def test_only_the_admin_reads_it_by_hand(client):
    assert client.post("/api/guild/refresh").status_code == 403


def test_whose_it_is(client, admin, blizzard_has, make_player):
    pau, laia = make_player("Pau")[0], make_player("Laia")[0]
    blizzard_has(ALL)
    url = f"/api/characters/{free(client)['Pim Pam']['id']}/player"
    # Anyone can take a free one, but not one that is of someone, nor leave it without a player
    assert client.put(url, json={"player_id": pau["id"]}).json()["player_id"] == pau["id"]
    assert client.put(url, json={"player_id": laia["id"]}).status_code == 409
    assert client.put(url, json={"player_id": None}).status_code == 403
    found = client.put(url, json={"player_id": laia["id"]}, headers=admin).json()
    assert found["player_id"] == laia["id"]
    assert client.put(url, json={"player_id": None}, headers=admin).json()["player_id"] is None
    # Typing its name is the same as choosing it
    body = {"name": "pim pam", "role": "healer"}
    mine = client.post(f"/api/players/{pau['id']}/characters", json=body).json()
    assert (mine["name"], mine["role"], mine["wow_class"]) == ("Pim Pam", "healer", "mage")
    # Taking it out only leaves it without a player
    client.delete(f"/api/characters/{mine['id']}")
    assert "Pim Pam" in free(client)


@pytest.fixture
def go(client, db, monkeypatch):
    """A log where some people went, read some minutes later."""

    def save(names: list[str], bosses: int = 2, start: datetime = NIGHT) -> dict:
        monkeypatch.setattr(outings, "fetch_roles", lambda url, fights: {})
        players = tuple(LogPlayer(n, name, "mage") for n, name in enumerate(names, 1))
        fights = []
        for n, number in enumerate(list(BARROW.values())[:bosses]):
            begin = start + timedelta(minutes=10 * n)
            fights.append(
                LogFight(n, number, begin, begin + timedelta(minutes=5), True, 0, players)
            )
        db.add(LogOwner(report="aaaaaaaa1", name=None))
        outings.save_log(db, "aaaaaaaa1", fights)
        monkeypatch.setattr(weeks, "utc_now", lambda: start + timedelta(minutes=30))
        outings.update_raids(db)
        return client.get(WEEK).json()

    return save


OUTSIDERS = [f"Guiri Num{n}" for n in range(3)]


def test_a_raid_of_people_without_player(client, db, admin, blizzard_has, make_player, go):
    blizzard_has(ALL)
    db.scalars(select(Guild)).one().first_read_at = NIGHT - timedelta(days=1)
    week = go(["Pim Pam", "Ñoño Uno", "Zas Tras", *OUTSIDERS])
    (raid,) = week["raids"]
    ids = {name: c["id"] for name, c in free(client).items()}
    assert {s["character_id"] for s in raid["signups"]} == set(ids.values())
    assert {s["player_id"] for s in raid["signups"]} == {None}
    assert len(raid["guests"]) == 3
    # Half of the raid is of the guild, so it is progress
    progress = client.get("/api/progress").json()[0]["bosses"]
    assert sum(boss["kills"] for boss in progress) == 2

    # Whoever claims one was there. With two of them, only one can be theirs in the same raid
    player, _ = make_player("Pau")
    for name in ("Pim Pam", "Zas Tras"):
        client.put(f"/api/characters/{ids[name]}/player", json={"player_id": player["id"]})
    (raid,) = client.get(WEEK).json()["raids"]
    owners = {s["character_id"]: s["player_id"] for s in raid["signups"]}
    assert owners == {
        ids["Pim Pam"]: player["id"],
        ids["Zas Tras"]: None,
        ids["Ñoño Uno"]: None,
    }

    # Without the player, the characters are still there, and in the raid
    client.delete(f"/api/players/{player['id']}", headers=admin)
    (raid,) = client.get(WEEK).json()["raids"]
    assert len(raid["signups"]) == 3
    assert len(free(client)) == 3

    # The admin can correct who came
    url = f"/api/raids/{raid['id']}/characters/{ids['Pim Pam']}"
    found = client.put(url, json={"role": "tank"}, headers=admin).json()
    assert "tank" in {s["role"] for s in found["signups"]}
    assert len(client.delete(url, headers=admin).json()["signups"]) == 2


def test_nothing_from_before_becomes_a_raid(client, db, blizzard_has, go):
    blizzard_has(ALL)  # the guild is read after that night
    week = go(["Pim Pam", "Ñoño Uno", "Zas Tras", *OUTSIDERS])
    assert week["raids"] == []
    assert len(week["outings"][0]["character_ids"]) == 3  # but everyone can see it


def test_an_answer_goes_with_the_person(client, db, admin, blizzard_has, make_player, make_raid):
    pau, laia = make_player("Pau")[0], make_player("Laia")[0]
    blizzard_has(ALL)
    number = free(client)["Pim Pam"]["id"]
    client.put(f"/api/characters/{number}/player", json={"player_id": pau["id"]})
    raid = make_raid("2099-12-26T21:30")
    body = {"status": "yes", "character_id": number}
    url = f"/api/raids/{raid['id']}/signups/{pau['id']}"
    assert client.put(url, json=body).status_code == 200
    client.put(f"/api/characters/{number}/player", json={"player_id": laia["id"]}, headers=admin)
    assert db.scalars(select(Signup).where(Signup.status == SignupStatus.YES)).all() == []


def test_no_logs_of_low_levels(db, client, blizzard_has, monkeypatch):
    blizzard_has(ALL)
    asked = []
    monkeypatch.setattr(kills, "check_character", lambda _, character: asked.append(character.name))
    kills.refresh_old(db)
    assert sorted(asked) == ["Pim Pam", "Zas Tras"]


@pytest.mark.parametrize("has_alpha", [True, False])
def test_the_emblem_is_painted(has_alpha):
    image = Image.new("RGBA", (40, 40), (0, 0, 0, 0 if has_alpha else 255))
    image.paste((200, 200, 200, 255), (10, 5, 30, 35))
    content = BytesIO()
    image.save(content, "PNG")
    picture = pictures.cut_emblem(content.getvalue(), "#dfa55a")
    assert (picture["width"], picture["height"]) == (20, 30)
    red, green, blue, alpha = pictures.read_image(picture["data"]).getpixel((10, 15))
    assert abs(red - 223) < 8 and abs(green - 165) < 8 and abs(blue - 90) < 8 and alpha > 190


def test_a_failure_is_not_repeated_at_once(monkeypatch, db):
    calls = []

    def fail(name):
        calls.append(name)
        raise BlizzardError("Blizzard is not answering")

    monkeypatch.undo()
    monkeypatch.setattr(blizzard, "fetch_guild", fail)
    monkeypatch.setattr(guild, "get_guild", lambda _: None)
    monkeypatch.setattr(guild, "_failed_at", datetime.min.replace(tzinfo=UTC))
    guild.refresh()
    guild.refresh()
    assert calls == ["Test Guild"]


def test_the_characters_are_the_same_rows(db, blizzard_has):
    blizzard_has(ALL)
    rows = db.scalars(select(Character).where(Character.in_guild)).all()
    assert {row.blizzard_id for row in rows} == {1, 2, 3}
