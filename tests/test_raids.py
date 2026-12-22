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
    guest = client.post(url, json={"name": "Amigo de Pau", "role": "healer"}).json()["guests"][0]
    assert client.delete(f"{url}/{guest['id']}").json()["guests"] == []


def test_log_link_only_from_warcraft_logs(client, make_raid):
    url = f"/api/raids/{make_raid()['id']}"
    good = "https://forever.warcraftlogs.com/reports/abc123"
    assert client.patch(url, json={"log_url": good}).json()["log_url"] == good
    # Changing something else keeps the link
    assert client.patch(url, json={"notes": "Traed pociones"}).json()["log_url"] == good
    assert client.patch(url, json={"log_url": "https://evil.example/x"}).status_code == 422
    assert client.patch(url, json={"log_url": "https://notwarcraftlogs.com/x"}).status_code == 422
    assert client.patch(url, json={"log_url": None}).json()["log_url"] is None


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


def test_delete_raid_with_everything_inside(client, make_player, make_raid):
    raid = make_raid()
    player, character = make_player("Gerard")
    sign(client, raid, player, character)
    client.put(f"/api/raids/{raid['id']}/kills", json={"bosses": ["Chillhowl"]})
    assert client.delete(f"/api/raids/{raid['id']}").status_code == 204
    assert client.get(f"/api/raids/{raid['id']}").status_code == 404
