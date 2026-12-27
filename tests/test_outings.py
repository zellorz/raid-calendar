from datetime import UTC, datetime, timedelta

import pytest

from raid_calendar.core import weeks
from raid_calendar.core.instances import INSTANCES
from raid_calendar.models import Role, SeenLog
from raid_calendar.services import outings
from raid_calendar.services.warcraft_logs import LogFight, LogPlayer

NIGHT = datetime(2026, 12, 24, 21, 0, tzinfo=UTC)  # 22:00 for the group
BARROW = {boss: n for n, boss in INSTANCES["barrow_deeps"].encounters.items()}
BOSSES = list(BARROW)
OTHERS = [f"Guest Number{n}" for n in range(6)]
WEEK = "/api/weeks/2026-12-23"


@pytest.fixture
def group(client, make_player):
    return [make_player(name) for name in ("Pau", "Laia", "Marc", "Nuria", "Oriol", "Rita")]


@pytest.fixture(autouse=True)
def roles(monkeypatch):
    """The first one of each log is the tank."""

    def fetch(url, fights):
        return {1: Role.TANK} | {n: Role.DPS for n in range(2, 11)}

    monkeypatch.setattr(outings, "fetch_roles", fetch)


@pytest.fixture
def at(monkeypatch):
    def move(minutes: int):
        monkeypatch.setattr(weeks, "utc_now", lambda: NIGHT + timedelta(minutes=minutes))

    return move


@pytest.fixture
def record(db, group, at):
    """Save a log with one pull every ten minutes, and look at it some minutes later."""

    def save(code, bosses, ours=3, start=0, now=None, names=None, wiped=(), others=OTHERS):
        names = names or [character["name"] for _, character in group[:ours]]
        players = tuple(LogPlayer(n, x, "mage") for n, x in enumerate(names + others, 1))
        fights = []
        for n, boss in enumerate(bosses):
            begin = NIGHT + timedelta(minutes=start + 10 * n)
            end = begin + timedelta(minutes=5)
            is_kill = boss not in wiped
            left = 0 if is_kill else 40
            fights.append(LogFight(n, BARROW[boss], begin, end, is_kill, left, players))
        outings.save_log(db, code, fights)
        at(start + 10 * len(bosses) if now is None else now)
        return outings.update_raids(db)

    return save


def raids(client) -> list[dict]:
    db_week = client.get(WEEK).json()
    return [raid for raid in db_week["raids"] if raid["kills"] or raid["log_urls"]]


def test_a_raid_is_created_while_it_goes_on(client, record, at, db):
    record("aaaaaaaa1", BOSSES[:1])
    (raid,) = raids(client)
    assert (raid["is_live"], raid["kills"], raid["part"]) == (True, BOSSES[:1], 1)
    assert datetime.fromisoformat(raid["starts_at"]) == NIGHT
    assert [s["role"] for s in raid["signups"]] == ["tank", "dps", "dps"]
    assert sorted(guest["name"] for guest in raid["guests"]) == OTHERS

    record("aaaaaaaa1", BOSSES[:3])
    (raid,) = raids(client)
    assert (raid["is_live"], len(raid["kills"]), len(raid["guests"])) == (True, 3, 6)
    at(25 + 59)
    assert outings.update_raids(db) is False
    at(25 + 60)
    assert outings.update_raids(db) is True
    assert raids(client)[0]["is_live"] is False


def test_with_two_it_only_shows_in_the_timeline(client, record, group):
    record("aaaaaaaa1", BOSSES[:4], ours=2, wiped=BOSSES[3:4])
    week = client.get(WEEK).json()
    assert week["raids"] == []
    (outing,) = week["outings"]
    assert outing["bosses"] == sorted(BOSSES[:3])
    assert (outing["wipes"], outing["people"], outing["raid_id"]) == (1, 8, None)
    assert outing["character_ids"] == [character["id"] for _, character in group[:2]]
    assert outing["reports"] == ["aaaaaaaa1"]


def test_one_with_other_people_is_followed_too(client, db, record, group, at, monkeypatch):
    record("aaaaaaaa1", BOSSES[:2], ours=1)
    row = db.get(SeenLog, ("aaaaaaaa1", "barrow_deeps"))
    first = outings.from_data(row.data)
    asked = []

    def fetch(url):
        asked.append(url)
        begin = NIGHT + timedelta(minutes=20)
        kill = first[0]
        new = LogFight(
            9, BARROW[BOSSES[2]], begin, begin + timedelta(minutes=5), True, 0, kill.players
        )
        return [*first, new]

    monkeypatch.setattr(outings, "fetch_fights", fetch)
    outings.refresh_live(db)
    week = client.get(WEEK).json()
    (outing,) = week["outings"]
    assert (outing["is_live"], len(outing["bosses"]), outing["raid_id"]) == (True, 3, None)
    # And the save of who is there
    (save,) = [s for s in week["saves"] if s["character_id"] == group[0][1]["id"]]
    assert save["bosses"] == 3

    at(25 + 60)  # an hour without pulls
    outings.refresh_live(db)
    assert len(asked) == 1
    assert client.get(WEEK).json()["outings"][0]["is_live"] is False


def test_it_takes_the_date_of_that_night(client, record, group, make_raid):
    tonight, tomorrow = make_raid("2026-12-24T21:30"), make_raid("2026-12-25T21:30")
    morning = make_raid("2026-12-24T11:00")
    absent, came = group[3], group[0]
    for player, character in (absent, came):
        client.put(
            f"/api/raids/{tonight['id']}/signups/{player['id']}",
            json={"status": "yes", "character_id": character["id"], "role": "healer"},
        )
    record("aaaaaaaa1", BOSSES[:5], now=60)
    (raid,) = raids(client)
    assert raid["id"] == tonight["id"]
    assert absent[0]["id"] not in {s["player_id"] for s in raid["signups"]}
    # What the person chose is better than what the log says
    assert next(s["role"] for s in raid["signups"] if s["player_id"] == came[0]["id"]) == "healer"
    # Nothing is decided about the other dates until it is over
    read = lambda raid: client.get(f"/api/raids/{raid['id']}").json()  # noqa: E731
    assert read(tomorrow)["part"] == 1
    client.post(f"/api/raids/{tonight['id']}/close")
    assert read(tonight)["is_live"] is False
    assert (read(tomorrow)["part"], read(morning)["part"]) == (2, 1)
    assert read(tomorrow)["earlier_kills"] == sorted(BOSSES[:5])


def test_everything_dead_closes_it(client, record, make_raid):
    later = make_raid("2026-12-26T21:30")
    assert record("aaaaaaaa1", BOSSES, ours=5) is True
    assert raids(client)[0]["is_live"] is False
    assert client.get(f"/api/raids/{later['id']}").json()["is_retired"] is True


def test_two_logs_of_the_same_raid(client, record):
    record("aaaaaaaa1", BOSSES[:4])
    # Someone starts later, and goes on when the first one has stopped
    record("bbbbbbbb2", BOSSES[2:6], start=20, now=300)
    (raid,) = raids(client)
    assert (len(raid["kills"]), len(raid["log_urls"]), raid["is_live"]) == (6, 2, False)
    (outing,) = client.get(WEEK).json()["outings"]
    assert (len(outing["bosses"]), outing["raid_id"]) == (6, raid["id"])


def test_a_log_uploaded_the_day_after(client, record):
    record("aaaaaaaa1", BOSSES[:4], now=300)
    assert raids(client)[0]["is_live"] is False
    assert record("bbbbbbbb2", BOSSES[:6], now=900) is True
    (raid,) = raids(client)
    assert (len(raid["kills"]), raid["is_live"]) == (6, False)


def test_the_second_part(client, record):
    record("aaaaaaaa1", BOSSES[:6], ours=5, now=300)
    record("bbbbbbbb2", BOSSES[6:], start=2 * 24 * 60, now=3 * 24 * 60)
    first, second = raids(client)
    assert (second["part"], second["continues_id"]) == (2, first["id"])
    assert (first["kills"], second["kills"]) == (sorted(BOSSES[:6]), sorted(BOSSES[6:]))


def test_the_same_raid_again_with_other_characters(client, record, group, make_raid):
    """It is not a second part: the bosses die again. And the first group can still go on."""
    record("aaaaaaaa1", BOSSES[:6], ours=5, now=300)
    later = make_raid("2026-12-28T21:30")
    alts = []
    for player, _ in group[:3]:
        body = {"name": f"{player['name']} Alt", "wow_class": "mage", "role": "dps"}
        client.post(f"/api/players/{player['id']}/characters", json=body)
        alts.append(body["name"])
    record("bbbbbbbb2", BOSSES, start=2 * 24 * 60, now=3 * 24 * 60, names=alts)
    first, second = raids(client)
    assert (second["part"], len(second["kills"])) == (1, 9)
    after = client.get(f"/api/raids/{later['id']}").json()
    assert (after["is_retired"], after["continues_id"]) == (False, first["id"])


def test_a_night_of_wipes(client, record):
    record("aaaaaaaa1", BOSSES[:1] * 3, wiped=BOSSES[:1], now=300)
    (raid,) = raids(client)
    assert (raid["kills"], raid["boss_logs"][0]["wipes"]) == ([], 3)


def test_a_deleted_raid_does_not_come_back(client, record, admin):
    record("aaaaaaaa1", BOSSES[:4], now=300)
    client.delete(f"/api/raids/{raids(client)[0]['id']}", headers=admin)
    record("aaaaaaaa1", BOSSES[:5], now=300)
    assert raids(client) == []
    (outing,) = client.get(WEEK).json()["outings"]

    body = {key: outing[key] for key in ("instance", "starts_at")} | {"report": "aaaaaaaa1"}
    assert client.post("/api/raids/from-log", json=body).status_code == 403
    assert client.post("/api/raids/from-log", json=body, headers=admin).status_code == 200
    assert (len(raids(client)[0]["kills"]), raids(client)[0]["is_live"]) == (5, False)


def test_what_was_corrected_by_hand_stays(client, db, record, admin, group):
    record("aaaaaaaa1", BOSSES[:4], now=300)
    url = f"/api/raids/{raids(client)[0]['id']}"
    client.delete(f"{url}/signups/{group[0][0]['id']}", headers=admin)
    outings.update_raids(db)
    assert len(client.get(url).json()["signups"]) == 2


def test_two_groups_at_the_same_time(client, record):
    """Each one with its own people, so they are two raids."""
    record("aaaaaaaa1", BOSSES[:4], ours=3, now=40)
    record("bbbbbbbb2", BOSSES[:3], names=["Nuriachar"], others=[f"Pug {n}" for n in range(9)])
    assert len(raids(client)) == 1
    assert len(client.get(WEEK).json()["outings"]) == 2


def test_old_ones_only_show_in_the_timeline(client, record):
    record("aaaaaaaa1", BOSSES[:4], start=-15 * 24 * 60, now=0)
    week = client.get("/api/weeks/2026-12-09").json()
    assert (len(week["raids"]), len(week["outings"])) == (0, 1)


def test_a_log_with_several_nights(client, db, record, at):
    record("aaaaaaaa1", BOSSES[:3], now=300)
    row = db.get(SeenLog, ("aaaaaaaa1", "barrow_deeps"))
    data = row.data
    later = [
        fight
        | {"id": 50 + n, "encounter": BARROW[BOSSES[n + 3]]}
        | {key: fight[key] + 86_400 for key in ("start", "end")}
        for n, fight in enumerate(data["fights"])
    ]
    row.data = data | {"fights": data["fights"] + later}
    row.last_at += timedelta(days=1)
    db.flush()
    at(24 * 60 + 30)
    assert outings.update_raids(db) is False  # the second one is still going on
    first, second = raids(client)
    assert (first["kills"], second["kills"]) == (sorted(BOSSES[:3]), sorted(BOSSES[3:6]))


def test_a_raid_marked_by_hand_is_in_the_timeline(client, group, make_raid):
    raid = make_raid()
    player, character = group[0]
    client.put(
        f"/api/raids/{raid['id']}/signups/{player['id']}",
        json={"status": "yes", "character_id": character["id"]},
    )
    client.put(f"/api/raids/{raid['id']}/kills", json={"bosses": BOSSES[:2]})
    (outing,) = client.get(WEEK).json()["outings"]
    assert (outing["raid_id"], outing["people"], outing["wipes"]) == (raid["id"], 1, None)


def test_a_few_with_strangers_decide_nothing_for_the_rest(client, record, make_raid):
    later = make_raid("2026-12-26T21:30")
    record("aaaaaaaa1", BOSSES, ours=3, now=300)
    after = client.get(f"/api/raids/{later['id']}").json()
    assert (after["is_retired"], after["part"], len(raids(client))) == (False, 1, 1)


def test_a_proposal_is_not_taken_without_most_of_its_people(client, record, group, make_raid):
    tonight = make_raid("2026-12-24T21:30")
    url = f"/api/raids/{tonight['id']}"
    for player, _ in group:
        client.put(f"{url}/signups/{player['id']}", json={"status": "yes"})
    record("aaaaaaaa1", BOSSES[:3], ours=2, now=300, names=["Pauchar", "Laiachar"])
    assert client.get(url).json()["kills"] == []
    client.delete(f"{url}/signups/{group[5][0]['id']}")
    client.delete(f"{url}/signups/{group[4][0]['id']}")
    record("bbbbbbbb2", BOSSES[:4], ours=3, now=300, others=["Other Person"] * 1)
    assert client.get(url).json()["kills"] == sorted(BOSSES[:4])


def test_after_a_mistake_the_proposal_is_as_it_was(client, record, group, make_raid, admin):
    url = f"/api/raids/{make_raid('2026-12-24T21:30')['id']}"
    answers = ("yes", "yes", "late", "maybe", "bench", "no")
    for (player, _), status in zip(group, answers, strict=True):
        client.put(f"{url}/signups/{player['id']}", json={"status": status})
    client.post(f"{url}/guests", json={"name": "Alguien Lejos", "spot": "healer"})
    before = client.get(url).json()
    record("aaaaaaaa1", BOSSES[:4], start=12, now=300)
    done = client.get(url).json()
    assert [s["status"] for s in done["signups"]] == ["yes"] * 3
    assert done["was_proposed"] and done["starts_at"] != before["starts_at"]
    assert client.delete(url, headers=admin).status_code == 204
    after = client.get(url).json()
    for key in ("starts_at", "kills", "log_urls", "was_proposed"):
        assert after[key] == before[key]
    people = lambda raid: [(s["player_id"], s["status"], s["spot"]) for s in raid["signups"]]  # noqa: E731
    assert people(after) == people(before)
    assert [(g["name"], g["spot"]) for g in after["guests"]] == [("Alguien Lejos", "healer")]
    record("aaaaaaaa1", BOSSES[:5], start=12, now=300)  # its log is not ours any more
    assert client.get(url).json()["kills"] == []


def test_one_boss_has_no_parts(client, admin, make_raid):
    first, second = (make_raid(f"2026-12-2{day}T21:30", "onyxias_lair") for day in (4, 6))
    link = "https://forever.warcraftlogs.com/reports/abcdefgh12345678"
    client.patch(f"/api/raids/{first['id']}", json={"log_url": link})
    assert client.get(f"/api/raids/{second['id']}").json()["part"] == 1
