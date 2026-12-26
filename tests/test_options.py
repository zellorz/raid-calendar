"""Several dates for the same raid, until it is done."""

from raid_calendar.core.instances import INSTANCES, Instance

BOSSES = list(INSTANCES[Instance.BARROW_DEEPS].bosses)


def parts(client, week="2099-12-23") -> list[tuple[str, int, bool]]:
    raids = client.get(f"/api/weeks/{week}").json()["raids"]
    return [(raid["starts_at"][8:10], raid["part"], raid["was_skipped"]) for raid in raids]


def kill(client, raid: dict, bosses: list[str], **extra) -> None:
    url = f"/api/raids/{raid['id']}/kills"
    assert client.put(url, json={"bosses": bosses}, **extra).status_code == 200


def create(client, *days: int, **extra) -> list[dict]:
    dates = [f"2099-12-{day}T21:30" for day in days]
    body = {"instance": "barrow_deeps", "dates": dates} | extra
    response = client.post("/api/raids", json=body)
    assert response.status_code == 201
    return response.json()


def test_several_dates_at_once(client):
    raids = create(client, 26, 24, 26, notes="Traed pociones")
    assert [raid["starts_at"][8:10] for raid in raids] == ["24", "26"]
    assert {raid["notes"] for raid in raids} == {"Traed pociones"}
    again = create(client, 26, 27)
    assert again[0]["id"] == raids[1]["id"]
    assert parts(client) == [("24", 1, False), ("26", 1, False), ("27", 1, False)]
    body = {"instance": "barrow_deeps", "dates": []}
    assert client.post("/api/raids", json=body).status_code == 422


def test_options_follow_what_was_done(client):
    first = create(client, 23)[0]
    url = f"/api/raids/{first['id']}/continue"
    dates = [f"2099-12-{day}T21:30" for day in (25, 26, 28)]
    options = client.post(url, json={"dates": dates, "bosses": BOSSES[:5]}).json()
    assert [raid["part"] for raid in options] == [2, 2, 2]
    assert all(len(raid["earlier_kills"]) == 5 for raid in options)

    # One is done: the later ones go on from there, and the earlier one stays as it was
    kill(client, options[1], BOSSES[5:7])
    assert parts(client) == [("23", 1, False), ("25", 2, False), ("26", 2, False), ("28", 3, False)]
    later = client.get(f"/api/raids/{options[2]['id']}").json()
    assert len(later["earlier_kills"]) == 7
    # Also a date that is added later without the button
    assert create(client, 27)[0]["part"] == 3


def test_finishing_removes_the_other_dates(client, admin):
    raids = create(client, 23, 25, 26)
    onyxia = create(client, 26, instance="onyxias_lair")[0]
    kill(client, raids[1], BOSSES)
    assert parts(client) == [("23", 1, True), ("25", 1, False), ("26", 1, True), ("26", 1, False)]

    # The admin can bring one back, and it stays even if the raid changes again
    url = f"/api/raids/{raids[2]['id']}/restore"
    assert client.post(url).status_code == 403
    assert client.post(url, headers=admin).json()["was_skipped"] is False
    kill(client, raids[1], BOSSES)
    assert client.get(f"/api/raids/{raids[2]['id']}").json()["was_skipped"] is False
    # Someone goes anyway: a new run, not a continuation
    kill(client, raids[2], BOSSES[:1])
    assert client.get(f"/api/raids/{raids[2]['id']}").json()["part"] == 1
    assert client.get(f"/api/raids/{onyxia['id']}").json()["was_skipped"] is False


def test_a_late_log_shows_a_retired_date(client):
    raids = create(client, 23, 25)
    kill(client, raids[1], BOSSES)
    kill(client, raids[0], BOSSES[:2])
    assert client.get(f"/api/raids/{raids[0]['id']}").json()["was_skipped"] is False


def test_admin_finishes_with_bosses_alive(client, admin):
    raids = create(client, 23, 25, 26)
    kill(client, raids[0], BOSSES[:8])
    url = f"/api/raids/{raids[0]['id']}/finish"
    assert client.post(url).status_code == 403
    assert client.post(url, headers=admin).status_code == 204
    assert parts(client) == [("23", 1, False), ("25", 2, True), ("26", 2, True)]
    assert create(client, 26)[0]["was_skipped"] is False  # creating it again brings it back


def test_finish_and_reopen(client, admin):
    raids = create(client, 23, 25, 26)
    url = f"/api/raids/{raids[0]['id']}"
    assert client.post(f"{url}/finish", headers=admin).status_code == 422  # nobody has gone yet
    kill(client, raids[0], BOSSES[:8])
    client.post(f"/api/raids/{raids[1]['id']}/finish", headers=admin)  # from any of the dates
    assert client.get(url).json()["is_finished"] is True
    assert client.delete(f"{url}/finish").status_code == 403
    assert client.delete(f"{url}/finish", headers=admin).status_code == 204
    assert client.get(url).json()["is_finished"] is False
    assert parts(client) == [("23", 1, False), ("25", 2, False), ("26", 2, False)]

    client.post(f"{url}/finish", headers=admin)
    client.post(f"/api/raids/{raids[2]['id']}/restore", headers=admin)  # only one of them
    assert parts(client) == [("23", 1, False), ("25", 2, True), ("26", 2, False)]


def test_after_the_reset_it_is_history(client, admin, make_player, make_raid):
    player, character = make_player("Pau")
    raid = make_raid("2026-12-22T21:30")  # the day before the reset
    url = f"/api/raids/{raid['id']}"
    assert raid["is_closed"] is True
    signup = {"status": "yes", "character_id": character["id"]}
    path = f"{url}/signups/{player['id']}"
    assert client.put(path, json=signup).status_code == 403
    assert client.put(path, json=signup, headers=admin).status_code == 200
    kills = {"bosses": BOSSES[:5]}
    assert client.put(f"{url}/kills", json=kills).status_code == 403
    assert client.put(f"{url}/kills", json=kills, headers=admin).status_code == 200
    # Not even the admin can go on with a save that is gone
    body = {"dates": ["2026-12-22T23:30"], "bosses": []}
    assert client.post(f"{url}/continue", json=body, headers=admin).status_code == 422
    assert make_raid("2026-12-24T21:30")["is_closed"] is False


def test_removing_the_log_does_not_reopen_the_raid(client, admin, make_player, make_raid):
    player, character = make_player("Pau")
    url = f"/api/raids/{make_raid()['id']}"
    signup = {"status": "yes", "character_id": character["id"]}
    client.put(f"{url}/signups/{player['id']}", json=signup)
    client.put(f"{url}/kills", json={"bosses": BOSSES[:5]})
    link = "https://forever.warcraftlogs.com/reports/abcdefgh12345678"
    client.patch(url, json={"log_url": link})
    after = client.patch(url, json={"log_url": None}, headers=admin).json()
    assert (after["log_urls"], after["is_closed"], after["was_skipped"]) == ([], True, False)
    assert (len(after["kills"]), len(after["signups"])) == (5, 1)
    assert client.delete(f"{url}/signups/{player['id']}").status_code == 403


def test_only_the_admin_creates_them_in_the_past(client, admin):
    # For the tests it is the 24th at 13:00
    for date, code in (("2026-12-23T22:00", 422), ("2026-12-24T09:00", 201)):
        body = {"instance": "onyxias_lair", "dates": [date]}
        assert client.post("/api/raids", json=body).status_code == code
    old = {"instance": "hyjal_summit", "dates": ["2026-11-20T22:00"]}
    assert client.post("/api/raids", json=old).json()["detail"] == "That day has passed"
    assert client.post("/api/raids", json=old, headers=admin).status_code == 201
