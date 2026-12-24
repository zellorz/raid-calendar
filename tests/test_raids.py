def sign(client, raid, player, character=None, status="yes", **extra):
    body = {"status": status, "character_id": character and character["id"], **extra}
    return client.put(f"/api/raids/{raid['id']}/signups/{player['id']}", json=body)


def test_changing_the_answer_keeps_one_signup(client, make_player, make_raid):
    raid = make_raid()
    player, character = make_player("Gerard", role="tank")
    first = sign(client, raid, player, character).json()
    assert first["signups"][0]["role"] == "tank"  # taken from the character
    second = sign(client, raid, player, status="no").json()
    assert len(second["signups"]) == 1
    assert second["signups"][0] == {
        "player_id": player["id"],
        "character_id": None,
        "role": None,
        "status": "no",
    }


def test_signup_needs_an_own_character(client, make_player, make_raid):
    raid = make_raid()
    player, _ = make_player("Gerard")
    _, other = make_player("Pau")
    assert sign(client, raid, player).status_code == 422
    assert sign(client, raid, player, other).status_code == 422


def test_guests(client, make_raid):
    raid = make_raid()
    url = f"/api/raids/{raid['id']}/guests"
    guest = client.post(
        url, json={"name": "Amigo de Pau", "role": "flex", "wow_class": "druid"}
    ).json()["guests"][0]
    assert guest["wow_class"] == "druid"
    assert client.delete(f"{url}/{guest['id']}").json()["guests"] == []


def test_log_link_only_from_warcraft_logs(client, admin, make_raid):
    url = f"/api/raids/{make_raid()['id']}"
    good = "https://forever.warcraftlogs.com/reports/abc123"
    assert client.patch(url, json={"log_url": good}).json()["log_url"] == good
    # Changing something else keeps the link
    assert (
        client.patch(url, json={"notes": "Traed pociones"}, headers=admin).json()["log_url"] == good
    )
    assert (
        client.patch(url, json={"log_url": "https://evil.example/x"}, headers=admin).status_code
        == 422
    )
    assert (
        client.patch(
            url, json={"log_url": "https://notwarcraftlogs.com/x"}, headers=admin
        ).status_code
        == 422
    )
    assert client.patch(url, json={"log_url": None}, headers=admin).json()["log_url"] is None


def test_kills_create_saves_for_those_who_went(client, make_player, make_raid):
    raid = make_raid()
    went, went_char = make_player("Gerard")
    maybe, maybe_char = make_player("Pau")
    sign(client, raid, went, went_char)
    sign(client, raid, maybe, maybe_char, status="maybe")
    kills = f"/api/raids/{raid['id']}/kills"
    client.put(kills, json={"bosses": ["Chillhowl", "Amethrax"]})

    save = {
        "character_id": went_char["id"],
        "instance": "barrow_deeps",
        "bosses": 2,
        "source": "raid",
        "reports": [],
    }
    assert client.get("/api/weeks/2026-12-23").json()["saves"] == [save]
    following = client.get("/api/weeks/2026-12-30").json()
    assert following["saves"] == []
    assert following["previous_saves"] == [save]

    # Correcting the raid corrects the saves
    client.put(kills, json={"bosses": []})
    assert client.get("/api/weeks/2026-12-23").json()["saves"] == []


def test_same_boss_in_two_raids_counts_once(client, make_player, make_raid):
    player, character = make_player("Gerard")
    for day, bosses in [("26", ["Chillhowl"]), ("27", ["Chillhowl", "Amethrax"])]:
        raid = make_raid(f"2026-12-{day}T21:30")
        sign(client, raid, player, character)
        client.put(f"/api/raids/{raid['id']}/kills", json={"bosses": bosses})
    assert client.get("/api/weeks/2026-12-23").json()["saves"][0]["bosses"] == 2


def test_unknown_boss_is_rejected(client, make_raid):
    url = f"/api/raids/{make_raid()['id']}/kills"
    assert client.put(url, json={"bosses": ["Bandalar"]}).status_code == 422  # it is from Hyjal


def test_manual_save(client, make_player):
    _, character = make_player("Gerard")
    body = {
        "character_id": character["id"],
        "instance": "hyjal_summit",
        "week": "2026-12-23",
        "bosses": 9,
    }
    assert client.put("/api/saves", json=body).status_code == 204
    assert client.get("/api/weeks/2026-12-23").json()["saves"][0]["source"] == "manual"
    assert client.put("/api/saves", json={**body, "bosses": 14}).status_code == 422
    client.put("/api/saves", json={**body, "bosses": 0})
    assert client.get("/api/weeks/2026-12-23").json()["saves"] == []


def test_only_admin_deletes_raids(client, admin, make_player, make_raid):
    raid = make_raid()
    player, character = make_player("Gerard")
    sign(client, raid, player, character)
    client.put(f"/api/raids/{raid['id']}/kills", json={"bosses": ["Chillhowl"]})
    assert client.delete(f"/api/raids/{raid['id']}").status_code == 403
    assert client.delete(f"/api/raids/{raid['id']}", headers=admin).status_code == 204
    assert client.get(f"/api/raids/{raid['id']}").status_code == 404


def continue_raid(client, raid, starts_at="2026-12-28T21:30", bosses=("Chillhowl",)):
    body = {"dates": [starts_at], "bosses": list(bosses)}
    return client.post(f"/api/raids/{raid['id']}/continue", json=body)


def test_continuation_keeps_the_dead_bosses(client, make_player, make_raid):
    raid = make_raid()
    both, both_char = make_player("Gerard")
    late, late_char = make_player("Pau")
    sign(client, raid, both, both_char)

    second = continue_raid(client, raid, bosses=["Chillhowl", "Amethrax"]).json()[0]
    assert second["part"] == 2
    assert second["continues_id"] == raid["id"]
    assert second["earlier_kills"] == ["Amethrax", "Chillhowl"]
    assert second["earlier_character_ids"] == [both_char["id"]]
    assert second["signups"] == [] and second["kills"] == []
    first = client.get(f"/api/raids/{raid['id']}").json()
    assert first["kills"] == ["Amethrax", "Chillhowl"]

    # A boss from the first day is not repeated; joining late gives the save of the whole raid
    sign(client, second, late, late_char)
    kills = f"/api/raids/{second['id']}/kills"
    assert client.put(kills, json={"bosses": ["Chillhowl", "Umbrinoth"]}).json()["kills"] == [
        "Umbrinoth"
    ]
    saves = client.get("/api/weeks/2026-12-23").json()["saves"]
    assert {save["character_id"]: save["bosses"] for save in saves} == {
        both_char["id"]: 2,
        late_char["id"]: 3,
    }


def test_continuation_rules(client, make_raid):
    raid = make_raid()
    assert continue_raid(client, raid, "2026-12-26T21:00").status_code == 422  # earlier
    assert continue_raid(client, raid, "2026-12-30T21:30").status_code == 422  # after the reset
    assert client.get(f"/api/raids/{raid['id']}").json()["kills"] == []
    second = continue_raid(client, raid).json()[0]
    assert continue_raid(client, raid).json()[0]["id"] == second["id"]  # the same date, once
    third = continue_raid(client, second, "2026-12-29T21:30", ["Amethrax"]).json()[0]
    assert third["part"] == 3
    assert third["earlier_kills"] == ["Amethrax", "Chillhowl"]
    # A part that was done cannot break the order. One that is only an option starts again
    url = f"/api/raids/{second['id']}"
    assert client.patch(url, json={"starts_at": "2027-01-02T21:30"}).status_code == 422
    url = f"/api/raids/{third['id']}"
    assert client.patch(url, json={"starts_at": "2027-01-02T21:30"}).json()["part"] == 1


def test_deleting_the_first_part_keeps_the_second(client, admin, make_raid):
    raid = make_raid()
    second = continue_raid(client, raid).json()[0]
    client.delete(f"/api/raids/{raid['id']}", headers=admin)
    assert client.get(f"/api/raids/{second['id']}").json()["part"] == 1


def test_onyxia(client, make_raid):
    raid = make_raid(instance="onyxias_lair")
    url = f"/api/raids/{raid['id']}/kills"
    assert client.put(url, json={"bosses": ["Onyxia"]}).json()["kills"] == ["Onyxia"]


def test_meta_says_who_is_admin(client, admin):
    assert client.get("/api/meta").json()["is_admin"] is False
    assert client.get("/api/meta", headers=admin).json()["is_admin"] is True


def test_creator(client, admin, make_player):
    player, _ = make_player("Pau")
    body = {"instance": "barrow_deeps", "dates": ["2026-12-26T21:30"]}
    raid = client.post("/api/raids", json=body | {"player_id": player["id"]}).json()[0]
    assert raid["created_by_id"] == player["id"]
    assert client.post("/api/raids", json=body | {"player_id": 0}).status_code == 404

    # The same day can have two raids, and a raid outlives whoever created it
    body["dates"] = ["2026-12-26T16:00"]
    assert client.post("/api/raids", json=body).json()[0]["created_by_id"] is None
    client.delete(f"/api/players/{player['id']}", headers=admin)
    assert client.get(f"/api/raids/{raid['id']}").json()["created_by_id"] is None
