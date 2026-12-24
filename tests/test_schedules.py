"""When each person could raid."""

WEEK = "2026-12-23"  # a Wednesday, the current week in the tests


def read(client, player: dict, week: str = WEEK) -> dict:
    rows = client.get(f"/api/weeks/{week}/schedules").json()
    return next(row for row in rows if row["player_id"] == player["id"])


def write(client, player: dict, hours: list[int], week: str | None = None) -> int:
    url = f"/api/players/{player['id']}/schedule"
    return client.put(url, json={"hours": hours, "week": week}).status_code


def test_usual_week_and_one_in_particular(client, make_player):
    player, _ = make_player("Pau")
    empty = {"player_id": player["id"], "usual": None, "week": None, "raids": []}
    assert read(client, player) == empty

    assert write(client, player, [22, 23]) == 204
    assert write(client, player, [23, 22, 46]) == 204  # again: there is only one usual week
    assert write(client, player, [], WEEK) == 204  # "this week I can't" is not the same as nothing
    assert read(client, player) == empty | {"usual": [22, 23, 46], "week": []}
    assert read(client, player, "2026-12-30") == empty | {"usual": [22, 23, 46]}

    assert client.delete(f"/api/players/{player['id']}/schedule/{WEEK}").status_code == 204
    assert read(client, player)["week"] is None


def test_what_is_not_valid(client, make_player):
    player, _ = make_player("Pau")
    assert write(client, player, [10, 25, 169]) == 204  # first, 01:00 of that night, and last
    for hour in (-1, 9, 26, 170):
        assert write(client, player, [hour]) == 422
    assert write(client, player, [22], "2026-12-24") == 422  # a Thursday
    assert write(client, player, [22], "2026-12-16") == 409  # already gone
    assert write(client, {"id": 999_999}, [22]) == 404


def test_saying_yes_to_a_raid_counts(client, make_player, make_raid):
    (pau, pauchar), (laia, _) = make_player("Pau"), make_player("Laia")
    raid = make_raid("2026-12-25T23:30")
    url = f"/api/raids/{raid['id']}/signups"
    yes = {"status": "yes", "character_id": pauchar["id"]}
    assert client.put(f"{url}/{pau['id']}", json=yes).is_success
    assert client.put(f"{url}/{laia['id']}", json={"status": "no"}).is_success
    # Friday is the third day. At 02:00 the grid ends
    assert read(client, pau)["raids"] == [48 + 23, 48 + 24, 48 + 25]
    assert read(client, laia)["raids"] == []
