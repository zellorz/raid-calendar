from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import delete, select

from raid_calendar.core.instances import Instance
from raid_calendar.models import BossPull
from raid_calendar.services import kills, saves, warcraft_logs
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
        "id": minute,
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
    state = {"fights": [], "roles": None, "status": 200, "report": True, "queries": []}

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/oauth/token":
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        state["queries"].append(request)
        if b"playerDetails" in request.content:
            details = {"data": {"playerDetails": state["roles"]}}
            if state["roles"] is None:  # what GraphQL answers to a field it doesn't have
                return httpx.Response(200, json={"errors": [{"message": "Unknown field"}]})
            return httpx.Response(
                200, json={"data": {"reportData": {"report": {"playerDetails": details}}}}
            )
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


def test_preview_and_apply(client, admin, answer, group):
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
    kill = {"kill_seconds": 300, "best_percent": None, "deaths": None, "speed_percent": None}
    assert preview["bosses"] == [
        {"boss": "Chillhowl", "wipes": 0, **kill},
        {"boss": "Amethrax", "wipes": 1, **kill},
        {
            "boss": "Ravus and Darlissa",
            "wipes": 2,
            "kill_seconds": None,
            "best_percent": 18.2,
            "deaths": None,
            "speed_percent": None,
        },
    ]
    assert preview["seconds"] == 45 * 60  # from minute 40 to minute 85
    members = {member["name"]: member for member in preview["members"]}
    assert set(members) == {"Tizona Vega", "Brumal Rey", "Someone Else"}
    assert members["Tizona Vega"]["character_id"] == ids["Tizona Vega"]
    assert members["Brumal Rey"]["character_id"] == ids["Brumal"]
    assert not members["Brumal Rey"]["is_suggestion"]
    assert members["Someone Else"]["player_id"] is None
    assert members["Someone Else"]["wow_class"] == "priest"
    assert preview["has_roles"] is False  # not knowing the roles doesn't stop the rest
    assert preview["absent_character_ids"] == [ids["Ausente Sol"]]
    assert client.get(url).json()["kills"] == []  # nothing saved yet

    body = {
        "url": URL,
        "pulls": preview["pulls"],
        "members": preview["members"],
        "remove_character_ids": preview["absent_character_ids"],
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
    assert [(guest["name"], guest["role"]) for guest in raid["guests"]] == [("Someone Else", None)]

    # Applying it again changes nothing, and removing the link removes what came from it
    again = client.post(f"{url}/log/apply", json=body).json()
    assert len(again["boss_logs"]) == 3
    assert {log["boss"]: log["wipes"] for log in again["boss_logs"]}["Ravus and Darlissa"] == 2
    assert len(again["guests"]) == 1
    raid = client.patch(url, json={"log_url": None}, headers=admin).json()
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


def pull(boss: str, seconds: int) -> dict:
    end = REPORT_START + timedelta(seconds=seconds)
    return {
        "boss": boss,
        "started_at": REPORT_START.isoformat(),
        "ended_at": end.isoformat(),
        "is_kill": True,
    }


def test_progress(client, make_raid, admin):
    client.headers.update(admin)  # weeks that have passed
    first, second = make_raid("2026-12-19T21:30"), make_raid("2026-12-26T21:30")
    client.put(f"/api/raids/{second['id']}/kills", json={"bosses": ["Chillhowl", "Amethrax"]})
    client.put(f"/api/raids/{first['id']}/kills", json={"bosses": ["Chillhowl"]})
    body = {
        "url": URL,
        "members": [],
        "pulls": [pull("Chillhowl", 252)],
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
        "members": [],
        "pulls": [pull("Bandalar", 60)],
    }
    url = f"/api/raids/{make_raid()['id']}/log/apply"
    assert client.post(url, json=body).status_code == 422


ROLES = {
    "tanks": [{"id": 1, "name": "Tizona Vega"}, {"id": 3, "name": "Someone Else"}],
    "healers": [{"id": 3, "name": "Someone Else"}],
    "dps": [{"id": 2, "name": "Brumal Rey"}],
}


def apply(client, url, preview, log=URL):
    body = {key: preview[key] for key in ("pulls", "members")} | {"url": log}
    return client.post(f"{url}/log/apply", json=body)


def test_roles_come_from_the_log(client, answer, group):
    url, _ = group
    answer["fights"], answer["roles"] = [fight(3491, 40, [1, 2, 3])], ROLES
    # First imported without roles, and then again with them
    client.post(f"{url}/guests", json={"name": "Someone Else", "role": "dps"})
    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    roles = {member["name"]: member["role"] for member in preview["members"]}
    assert roles == {"Tizona Vega": "tank", "Brumal Rey": "dps", "Someone Else": "flex"}
    assert [m["name"] for m in preview["members"] if m["is_guest"]] == ["Someone Else"]
    raid = apply(client, url, preview).json()
    assert [(g["name"], g["role"]) for g in raid["guests"]] == [("Someone Else", "flex")]


def test_player_without_character_is_suggested_by_nick(client, answer, make_raid):
    """The nick is the character name and there is no character: it was imported as a guest."""
    answer["fights"], answer["roles"] = [fight(3491, 40, [1, 3])], ROLES
    player = client.post(
        "/api/players", json={"name": "TIZÓNA", "device_id": "device-of-tizona"}
    ).json()
    url = f"/api/raids/{make_raid()['id']}"
    client.post(f"{url}/guests", json={"name": "Tizona Vega", "role": "dps"})

    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    mine = next(member for member in preview["members"] if member["name"] == "Tizona Vega")
    assert (mine["player_id"], mine["character_id"]) == (player["id"], None)
    assert mine["is_suggestion"] and mine["is_guest"]

    raid = apply(client, url, preview).json()
    assert [guest["name"] for guest in raid["guests"]] == ["Someone Else"]  # no longer a guest
    assert [(s["player_id"], s["role"]) for s in raid["signups"]] == [(player["id"], "tank")]
    character = client.get("/api/players").json()[0]["characters"][0]
    assert (character["name"], character["wow_class"]) == ("Tizona Vega", "druid")
    # Next time it is recognized without asking
    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    mine = next(member for member in preview["members"] if member["name"] == "Tizona Vega")
    assert mine["character_id"] == character["id"] and not mine["is_suggestion"]


def test_linking_a_misspelled_character_fixes_its_name(client, answer, group):
    url, ids = group
    answer["fights"] = [fight(3491, 40, [3])]
    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    players = {c["id"]: p["id"] for p in client.get("/api/players").json() for c in p["characters"]}
    wrong = ids["Ausente Sol"]
    preview["members"][0] |= {"player_id": players[wrong], "character_id": wrong}
    raid = apply(client, url, preview).json()
    assert raid["guests"] == []
    names = {c["id"]: c["name"] for p in client.get("/api/players").json() for c in p["characters"]}
    assert names[wrong] == "Someone Else"

    # The same person cannot be two in one raid
    preview["members"].append({**preview["members"][0], "name": "Another One"})
    assert apply(client, url, preview).status_code == 422


def test_update_guest(client, make_raid):
    url = f"/api/raids/{make_raid()['id']}/guests"
    guest = client.post(url, json={"name": "Primo", "role": "dps"}).json()["guests"][0]
    raid = client.put(f"{url}/{guest['id']}", json={"name": "Primo", "role": "tank"}).json()
    assert raid["guests"][0]["role"] == "tank"


def test_two_logs_are_added_up(client, admin, answer, group):
    """One friend recorded the first bosses and some wipes, and another one the end."""
    url, _ = group
    second = URL.replace("aBcDeFgH", "zZzZzZzZ")
    answer["fights"] = [
        fight(3491, 40, [1]),
        fight(3484, 50, [1], left=60),
        fight(3484, 60, [1], left=30),
    ]
    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    assert preview["is_addition"] is False
    apply(client, url, preview)

    # The wipe of minute 60 is in both, a bit shorter here: it only counts once
    shared = fight(3484, 60, [1], left=30) | {"startTime": 60 * MINUTE + 40_000}
    answer["fights"] = [shared, fight(3484, 70, [1], left=20), fight(3484, 80, [1])]
    preview = client.post(f"{url}/log/preview", json={"url": second}).json()
    assert preview["is_addition"] is True
    assert [(boss["boss"], boss["wipes"]) for boss in preview["bosses"]] == [
        ("Chillhowl", 0),
        ("Amethrax", 3),
    ]
    raid = apply(client, url, preview, second).json()
    assert sorted(raid["kills"]) == ["Amethrax", "Chillhowl"]
    assert {log["boss"]: log["wipes"] for log in raid["boss_logs"]} == {
        "Chillhowl": 0,
        "Amethrax": 3,
    }
    assert raid["log_seconds"] == 45 * 60
    assert len(raid["log_urls"]) == 2
    # The save of whoever came shows both, because each one has a boss
    save, *_ = client.get(f"/api/weeks/{raid['week']}").json()["saves"]
    assert (save["bosses"], len(save["reports"])) == (2, 2)

    # Importing the first one again changes nothing
    answer["fights"] = [
        fight(3491, 40, [1]),
        fight(3484, 50, [1], left=60),
        fight(3484, 60, [1], left=30),
    ]
    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    assert apply(client, url, preview).json()["boss_logs"] == raid["boss_logs"]

    # Without the link, everything that came from the logs goes away
    raid = client.patch(url, json={"log_url": None}, headers=admin).json()
    assert (raid["log_urls"], raid["boss_logs"]) == ([], [])


def test_a_raid_with_a_log_is_only_for_the_admin(client, admin, make_player, make_raid):
    player, character = make_player("Pau")
    raid = make_raid()
    url, signup = f"/api/raids/{raid['id']}", f"/api/raids/{raid['id']}/signups/{player['id']}"
    going = {"status": "yes", "character_id": character["id"]}
    client.put(signup, json=going)
    client.put(f"{url}/kills", json={"bosses": ["Chillhowl"]})
    link = "https://forever.warcraftlogs.com/reports/abcdefgh12345678"
    assert client.patch(url, json={"log_url": link}).status_code == 200  # it had none

    guest = {"name": "Alguien", "role": "dps"}
    attempts = [
        lambda **extra: client.patch(url, json={"log_url": None}, **extra),
        lambda **extra: client.put(f"{url}/kills", json={"bosses": []}, **extra),
        lambda **extra: client.post(f"{url}/guests", json=guest, **extra),
        lambda **extra: client.delete(f"{url}/loot", **extra),
        lambda **extra: client.delete(signup, **extra),
    ]
    assert [attempt().status_code for attempt in attempts] == [403] * 5
    # Going on another day is fine, but it doesn't remove what died
    body = {"dates": ["2026-12-27T21:30"], "bosses": []}
    assert client.post(f"{url}/continue", json=body).status_code == 201
    result = client.get(url).json()
    assert (len(result["signups"]), result["kills"]) == (1, ["Chillhowl"])

    for attempt in reversed(attempts):
        assert attempt(headers=admin).status_code in (200, 201)


def test_bosses_link_to_their_fight(client, db, answer, group, monkeypatch):
    url, _ = group
    answer["fights"] = [
        fight(3491, 40, [1]),
        fight(3484, 50, [1], left=30) | {"id": 7},
        fight(3484, 60, [1], left=70) | {"id": 9},
    ]
    preview = client.post(f"{url}/log/preview", json={"url": URL}).json()
    raid = apply(client, url, preview).json()
    report = URL.split("#")[0].split("?")[0]
    kill_id = answer["fights"][0]["id"]
    links = {"Chillhowl": f"{report}?fight={kill_id}", "Amethrax": f"{report}?fight=9"}
    assert raid["boss_links"] == links  # the last try, not the best one

    # The next part keeps them, and a kill there is better than an old try
    body = {"dates": ["2026-12-27T21:30"], "bosses": []}
    following = client.post(f"{url}/continue", json=body).json()[0]
    assert following["boss_links"] == links

    # Imported before we kept the number: it is found later
    for pull in db.scalars(select(BossPull)):
        pull.fight_id = None
    db.commit()
    assert client.get(url).json()["boss_links"] == dict.fromkeys(links, report)
    monkeypatch.setattr(kills, "_asked_fights", {})
    kills.fill_fights(db)
    db.expire_all()
    assert client.get(url).json()["boss_links"] == links

    # And even before that, when we kept no pulls
    db.execute(delete(BossPull))
    db.commit()
    db.expire_all()
    before = client.get(url).json()
    assert before["boss_links"] == {"Chillhowl": report}
    kills.fill_fights(db)  # it asked a moment ago
    assert client.get(url).json() == before
    monkeypatch.setattr(kills, "_asked_fights", {})
    kills.fill_fights(db)
    db.expire_all()
    after = client.get(url).json()
    assert after["boss_links"] == links
    assert after["kills"] == before["kills"]
    assert after["boss_logs"] == before["boss_logs"]


def test_no_log_no_links(client, make_raid):
    url = f"/api/raids/{make_raid()['id']}"
    raid = client.put(f"{url}/kills", json={"bosses": ["Chillhowl"]}).json()
    assert raid["boss_links"] == {}
    raid = client.patch(url, json={"log_url": URL}).json()
    assert raid["boss_links"] == {"Chillhowl": URL.split("?")[0]}


def test_a_single_boss_killed_on_our_own(client, db, make_player):
    _, character = make_player("Pau")
    for instance, boss in ((Instance.ONYXIAS_LAIR, "Onyxia"), (Instance.BARROW_DEEPS, "Chillhowl")):
        saves.add_kill(db, character["id"], instance, boss, datetime.now(UTC))
    progress = {entry["instance"]: entry["bosses"] for entry in client.get("/api/progress").json()}
    assert progress["onyxias_lair"][0]["by_ourselves"]
    assert progress["onyxias_lair"][0]["kills"] == 0
    # The big ones are only for the group
    assert not any(boss["by_ourselves"] for boss in progress["barrow_deeps"])


@pytest.mark.parametrize(("guests", "counts"), [(2, True), (3, False)])
def test_progress_needs_half_of_the_raid(client, admin, make_player, make_raid, guests, counts):
    client.headers.update(admin)  # weeks that have passed
    people = [make_player(name) for name in ("Pau", "Laia")]
    for instance, boss in (("barrow_deeps", "Chillhowl"), ("onyxias_lair", "Onyxia")):
        url = f"/api/raids/{make_raid('2026-12-10T21:30', instance)['id']}"
        for player, character in people:
            body = {"status": "yes", "character_id": character["id"]}
            assert client.put(f"{url}/signups/{player['id']}", json=body).status_code == 200
        for number in range(guests):
            assert client.post(f"{url}/guests", json={"name": f"Guest {number}"}).is_success
        assert client.put(f"{url}/kills", json={"bosses": [boss]}).status_code == 200

    progress = {entry["instance"]: entry["bosses"] for entry in client.get("/api/progress").json()}
    chillhowl = next(b for b in progress["barrow_deeps"] if b["boss"] == "Chillhowl")
    assert (chillhowl["kills"], chillhowl["by_ourselves"]) == (int(counts), False)
    # The one of a single boss is done anyway
    assert progress["onyxias_lair"][0]["by_ourselves"] is not counts
    assert len(client.get("/api/bosses/barrow_deeps/Chillhowl").json()["raids"]) == int(counts)
    # The bosses that a character has killed don't depend on who was there
    found = client.get(f"/api/characters/{people[0][1]['id']}/raids").json()
    assert found == {"raids": 2 if counts else 0, "bosses": 2}
