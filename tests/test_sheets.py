import json
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path

import httpx
import pytest
from PIL import Image
from sqlalchemy import func, select

from raid_calendar.models import CharacterSheet, Picture, RaidLook
from raid_calendar.services import blizzard, sheets
from raid_calendar.services.pictures import ANY_HEAD, HEADS, cut_head, save_picture
from raid_calendar.services.raid_photo import freeze_photos

# A real answer, shortened
ANSWERS = json.loads((Path(__file__).parent / "data" / "blizzard_character.json").read_text())
GUEST = "/profile/wow/character/primo-lejano/character-media"
CHARACTER = "/profile/wow/character/nerissa-vale"


def portrait(color: str) -> bytes:
    """A picture like Blizzard's: someone in the middle, with a staff sticking out to the left."""
    image = Image.new("RGBA", (1600, 1200))
    image.paste(color, (700, 400, 900, 1000))
    image.paste(color, (500, 700, 700, 720))
    file = BytesIO()
    image.save(file, "PNG")
    return file.getvalue()


@pytest.fixture
def server(monkeypatch):
    """Replace Blizzard with a fake that only has one character."""
    state = {"down": False, "missing": set(), "levels": True, "asked": [], "color": "red"}

    def handle(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/token":
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        if request.url.host == "render.worldofwarcraft.com":
            return httpx.Response(200, content=portrait(state["color"]))
        state["asked"].append(path)
        if state["down"]:
            return httpx.Response(502)
        if path.startswith("/data/wow/media/item/"):
            return httpx.Response(200, json=ANSWERS["/item-media"])
        if path.startswith("/data/wow/item/"):
            level = 10 if path.endswith("/3427") else 60  # the shirt
            return httpx.Response(200, json={"level": level} if state["levels"] else {})
        if path == GUEST:
            return httpx.Response(200, json=ANSWERS["/character-media"])
        part = path.removeprefix(CHARACTER) or "/profile"
        if not path.startswith(CHARACTER) or part in state["missing"] | {
            "/titles",
            "/achievements/statistics",
        }:
            return httpx.Response(404)
        return httpx.Response(200, json=ANSWERS[part])

    original = httpx.Client
    monkeypatch.setattr(
        blizzard.httpx,
        "Client",
        lambda **options: original(transport=httpx.MockTransport(handle), **options),
    )
    monkeypatch.setattr(blizzard, "_token", None)
    return state


@pytest.fixture
def character(client, make_player):
    player, _ = make_player("Nerea")
    return client.post(
        f"/api/players/{player['id']}/characters",
        json={"name": "Nerissa Vale", "wow_class": "mage", "role": "dps"},
    ).json()


def make_old(db, character, **age):
    db.get(CharacterSheet, character["id"]).checked_at -= timedelta(**age)
    db.commit()


def test_sheet(client, server, character):
    sheet = client.get(f"/api/characters/{character['id']}/sheet").json()

    assert sheet["error"] is None
    # The empty space is gone, and the middle is still the character and not the staff
    picture = sheet["portrait"]
    assert (picture["width"], picture["height"], picture["center"]) == (400, 600, 0.75)
    data = sheet["data"]
    assert (data["name"], data["level"], data["race"]) == ("Nerissa Vale", 60, "Undead")
    assert data["guild"] == "The Night Shift"
    assert data["item_level"] == 63.4  # from our own list, and the shirt doesn't count
    assert data["ruleset"] == "pvp"
    assert data["stats"]["spell_hit"] == 13.3 and data["stats"]["intellect"] == 302

    items = {item["slot"]: item for item in data["items"]}
    assert items["CHEST"]["enchants"] == ["Intellect +6"]
    assert items["CHEST"]["effects"] == ["Use: Restores 375 to 625 mana. (5 Min Cooldown)"]
    assert items["HEAD"]["stats"] == ["73 Armor"]
    assert items["HEAD"]["bonuses"][:2] == ["+1% Hit", "+33 Spell Power"]
    assert "+1% Critical Strike" in items["CHEST"]["bonuses"]
    assert items["HEAD"]["icon"].endswith("133164.jpg")
    assert items["FINGER_1"]["kind"] == "Finger"
    assert items["WRIST"]["item_set"] == {
        "name": "Sorcerer's Regalia (2/8)",
        "active_effects": ["Set: +8 All Resistances."],
    }
    assert items["HEAD"]["item_set"] is None
    assert items["MAIN_HAND"]["stats"][0] == "100 - 151 Damage, Speed 2.90"

    active = next(build for build in data["builds"] if build["is_active"])
    assert [(tree["name"], tree["points"]) for tree in active["trees"]] == [
        ("Arcane", 32),
        ("Fire", 16),
        ("Frost", 3),
    ]


def test_sheet_is_kept_for_a_while(client, db, server, character):
    url = f"/api/characters/{character['id']}/sheet"
    client.get(url)
    asked = len(server["asked"])
    client.get(url)
    client.post(f"{url}/refresh")  # too soon
    assert len(server["asked"]) == asked

    make_old(db, character, minutes=11)
    client.get(url)
    assert len(server["asked"]) == asked
    client.post(f"{url}/refresh")
    assert len(server["asked"]) == asked + 7  # the items were already known

    make_old(db, character, hours=7)
    client.get(url)
    assert len(server["asked"]) == asked + 14


def test_failure_keeps_the_old_copy(client, db, server, character):
    url = f"/api/characters/{character['id']}/sheet"
    first = client.get(url).json()
    make_old(db, character, hours=7)
    server["down"] = True
    sheet = client.get(url).json()
    assert sheet["error"] == "Blizzard is not answering"
    assert sheet["data"] == first["data"] and sheet["updated_at"] == first["updated_at"]


def test_optional_parts_can_be_missing(client, server, character):
    server["missing"] = {"/character-media", "/specializations", "/statistics"}
    sheet = client.get(f"/api/characters/{character['id']}/sheet").json()
    data = sheet["data"]
    assert data["items"] and sheet["portrait"] is None
    assert data["builds"] == [] and data["stats"] == {}


def test_items_missing_from_our_list(client, db, server, character, monkeypatch):
    monkeypatch.setattr(sheets, "ITEM_LEVELS", {})
    url = f"/api/characters/{character['id']}/sheet"
    server["levels"] = False
    assert client.get(url).json()["data"]["item_level"] is None
    # Asked again the next time, in case Blizzard has added them
    server["levels"] = True
    make_old(db, character, hours=7)
    assert client.get(url).json()["data"]["item_level"] == 60


def test_unknown_character_and_new_name(client, server, character):
    url = f"/api/characters/{character['id']}"
    client.get(f"{url}/sheet")

    def rename(name: str) -> dict:
        client.put(url, json={"name": name, "wow_class": "mage", "role": "dps"})
        return client.get(f"{url}/sheet").json()

    sheet = rename("Someone Else")
    assert sheet["data"] is None and sheet["portrait"] is None
    assert sheet["error"] == "Blizzard does not have this character"
    assert rename("Nerissa")["error"] == "The character needs its surname"
    assert rename("nerissa-vale")["data"]["name"] == "Nerissa Vale"


def test_only_level_60_can_raid(client, db, server, character, make_raid):
    client.get(f"/api/characters/{character['id']}/sheet")
    url = f"/api/raids/{make_raid()['id']}/signups/{character['player_id']}"
    body = {"status": "yes", "character_id": character["id"]}
    assert client.put(url, json=body).status_code == 200

    sheet = db.get(CharacterSheet, character["id"])
    sheet.data = sheet.data | {"level": 59}
    db.commit()
    assert client.put(url, json=body).status_code == 422
    assert client.put(url, json={"status": "no"}).status_code == 200


def test_class_comes_from_blizzard(client, server, make_player):
    player, _ = make_player("Nerea")
    url = f"/api/players/{player['id']}/characters"
    found = client.post(url, json={"name": "nerissa vale", "role": "healer"}).json()
    assert (found["name"], found["wow_class"]) == ("Nerissa Vale", "mage")

    # Changing only the role asks nothing
    asked = len(server["asked"])
    edited = client.put(
        f"/api/characters/{found['id']}", json={"name": "Nerissa Vale", "role": "dps"}
    ).json()
    assert (edited["wow_class"], edited["role"]) == ("mage", "dps")
    assert len(server["asked"]) == asked

    # Someone that Blizzard doesn't know needs the class by hand
    unknown = {"name": "Nobody Known", "role": "tank"}
    assert client.post(url, json=unknown).status_code == 424
    assert client.post(url, json=unknown | {"wow_class": "druid"}).status_code == 201


def test_names_cannot_change_the_address():
    assert blizzard.slug(" José  Pérez ") == "josé-pérez"
    with pytest.raises(blizzard.BlizzardError):
        blizzard.fetch_character("oneword")


def test_summaries(client, db, server, character, monkeypatch):
    monkeypatch.setattr(sheets, "refresh_old_sheets", lambda: None)
    assert client.get("/api/sheets").json() == []
    client.get(f"/api/characters/{character['id']}/sheet")
    [summary] = client.get("/api/sheets").json()
    assert (summary["spec"], summary["level"], summary["item_level"]) == ("Arcane", 60, 63.4)

    # Saved by a version of the app with other fields: ignored, and asked again
    db.get(CharacterSheet, character["id"]).data = {"name": "Old"}
    db.commit()
    assert client.get("/api/sheets").json() == []
    assert client.get(f"/api/characters/{character['id']}/sheet").json()["data"]["level"] == 60


def test_disabled_without_keys(client, character, monkeypatch):
    monkeypatch.setattr(blizzard.settings, "blizzard_client_id", None)
    assert client.get("/api/meta").json()["has_sheets"] is False
    assert client.get("/api/sheets").json() == []
    assert client.get(f"/api/characters/{character['id']}/sheet").status_code == 503


def test_picture(anonymous, client, db, server, character):
    picture = client.get(f"/api/characters/{character['id']}/sheet").json()["portrait"]
    del anonymous.headers["X-Invite-Key"]  # an <img> cannot send it
    response = anonymous.get(f"/api/pictures/{picture['id']}")
    assert response.headers["Content-Type"] == "image/webp"
    assert "immutable" in response.headers["Cache-Control"]
    assert Image.open(BytesIO(response.content)).size == (400, 600)
    assert anonymous.get("/api/pictures/other").status_code == 404


def test_close_up(client, db, server, character, monkeypatch):
    monkeypatch.setattr(sheets, "refresh_old_sheets", lambda: None)
    client.get(f"/api/characters/{character['id']}/sheet")
    [summary] = client.get("/api/sheets").json()
    head = Image.open(BytesIO(client.get(f"/api/pictures/{summary['avatar_id']}").content))
    side = HEADS["Undead", "MALE"][2]
    assert head.size == (side, side)
    red, *_, alpha = head.convert("RGBA").getpixel((side // 2, side // 2))
    assert red > 250 and alpha == 255
    assert cut_head(portrait("red"), "Gnome", "MALE")["width"] == ANY_HEAD[2]


def test_only_pictures_from_blizzard(db, server):
    assert save_picture(db, "http://localhost:5432/") is None
    assert save_picture(db, "https://render.worldofwarcraft.com.evil.example/a.png") is None


def test_group_picture_is_frozen(client, db, server, character, make_raid, admin):
    client.headers.update(admin)  # weeks that have passed
    yesterday = datetime.now(UTC) - timedelta(days=1)
    raid = make_raid(yesterday.strftime("%Y-%m-%dT%H:%M"))
    url = f"/api/raids/{raid['id']}"
    client.put(
        f"{url}/signups/{character['player_id']}",
        json={"status": "yes", "character_id": character["id"], "role": "dps"},
    )
    for name in ["Primo Lejano", "Nobody Known"]:
        guests = client.post(f"{url}/guests", json={"name": name, "role": "dps"}).json()["guests"]
    client.get(f"/api/characters/{character['id']}/sheet")

    def looks() -> dict:
        freeze_photos(db)
        db.expire_all()
        return {
            look["character_id"] or look["guest_id"]: look["picture"] and look["picture"]["id"]
            for look in client.get(url).json()["looks"]
        }

    first = looks()
    red = first[character["id"]]
    assert first == {character["id"]: red, guests[0]["id"]: red, guests[1]["id"]: None}
    # The same look is stored once, next to the head of the one with a sheet
    assert db.scalar(select(func.count()).select_from(Picture)) == 2

    # New clothes change the sheet, but not the picture of that raid
    server["color"] = "blue"
    make_old(db, character, hours=7)
    sheet = client.get(f"/api/characters/{character['id']}/sheet").json()
    assert sheet["portrait"]["id"] != red
    asked = len(server["asked"])
    assert looks() == first
    assert len(server["asked"]) == asked

    # A corrected name is someone else
    client.put(f"{url}/guests/{guests[1]['id']}", json={"name": "Primo Lejano", "role": "dps"})
    assert looks()[guests[1]["id"]] == sheet["portrait"]["id"]


def test_future_raids_are_not_frozen(client, db, server, character, make_raid):
    raid = make_raid("2030-01-05T21:30")
    url = f"/api/raids/{raid['id']}"
    going = {"status": "yes", "character_id": character["id"]}
    client.put(f"{url}/signups/{character['player_id']}", json=going)
    client.get(f"/api/characters/{character['id']}/sheet")
    guest = {"name": "Primo Lejano", "role": "dps"}
    client.post(f"{url}/guests", json=guest)

    def look() -> dict:
        freeze_photos(db)
        db.expire_all()
        [only] = client.get(url).json()["looks"]  # the character has its sheet for that
        assert only["guest_id"]
        return only["picture"]

    # The guest shows from the first day, and gets a new picture every now and then
    before = look()
    server["color"] = "blue"
    assert look() == before
    db.scalars(select(RaidLook)).one().taken_at -= timedelta(days=2)
    db.commit()
    assert look() != before


def without_each_field(data):
    """Copies of the data, each one with a single field missing, at any depth."""
    if isinstance(data, dict):
        for key, value in data.items():
            yield {name: other for name, other in data.items() if name != key}
            yield data | {key: None}
            for smaller in without_each_field(value):
                yield data | {key: smaller}
    elif isinstance(data, list) and data:
        for smaller in without_each_field(data[0]):
            yield [smaller, *data[1:]]


@pytest.mark.parametrize("part", ["/equipment", "/specializations", "/statistics"])
def test_any_field_can_be_missing(part):
    parts = ["/equipment", "/specializations", "/statistics"]
    for broken in without_each_field(ANSWERS[part]):
        answers = [broken if name == part else ANSWERS[name] for name in parts]
        assert blizzard.parse_character(ANSWERS["/profile"], *answers).level == 60


def test_strange_enchants_and_ammo():
    chest = next(
        item for item in ANSWERS["/equipment"]["equipped_items"] if item["slot"]["type"] == "CHEST"
    )
    enchants = [
        *chest["enchantments"],
        {"enchantment_id": 1666, "enchantment_slot": {"id": 8}},  # seen for real, without a text
        {"display_string": "Wizard Oil", "enchantment_slot": {"id": 1, "type": "TEMPORARY"}},
    ]
    assert blizzard.parse_item(chest | {"enchantments": enchants}, {}).enchants == ["Intellect +6"]
    assert "AMMO" in blizzard.NOT_COUNTED


def test_unexpected_answer_is_not_an_outage(client, server, character, monkeypatch):
    monkeypatch.setitem(ANSWERS, "/profile", {"name": "Nerissa"})
    sheet = client.get(f"/api/characters/{character['id']}/sheet").json()
    assert sheet["error"] == "Blizzard sent something unexpected"


def test_title():
    title = {"active_title": {"name": "the Explorer", "display_string": "{name} the Explorer"}}
    assert blizzard.parse_title(title, "Nerissa Vale") == "Nerissa Vale the Explorer"
    assert blizzard.parse_title({"titles": []}, "Nerissa Vale") is None


def test_ratings_are_shown_as_percentages():
    statistics = {"melee_hit": {"rating_normalized": 0, "rating_bonus": 0.0}}
    assert blizzard.parse_rates(statistics, 60) == blizzard.RATES_AT_60
    assert blizzard.parse_rates(statistics, 42) == {}
    statistics = {"dodge": {"rating_normalized": 24, "rating_bonus": 2.0}}
    rates = blizzard.parse_rates(statistics, 60)
    assert rates["DODGE_RATING"] == 12

    hit = {"type": {"type": "HIT_RATING", "name": "Hit"}, "value": 13}
    assert blizzard.stat_text(hit, rates) == "+1.3% Hit"
    # Without a rate, better the points than a wrong percentage
    parry = {"type": {"type": "PARRY_RATING"}, "display": {"display_string": "+20 Parry"}}
    assert blizzard.stat_text(parry, rates) == "+20 Parry"


def test_last_onyxia_kill():
    stat = {"id": 1098, "quantity": 2.0, "last_updated_timestamp": 1797545036000}
    answer = {"categories": [{"sub_categories": [{"statistics": [{"id": 1}, stat]}]}, {}]}
    assert blizzard.parse_onyxia_kill(answer) == datetime(2026, 12, 17, 22, 3, 56, tzinfo=UTC)
    assert blizzard.parse_onyxia_kill({}) is None
