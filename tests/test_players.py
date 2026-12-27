def test_names_are_unique_ignoring_case(client, make_player):
    make_player("Gerard")
    other = {"name": "GERARD", "device_id": "another-device-1"}
    assert client.post("/api/players", json=other).status_code == 409


def test_one_player_per_device(client, admin):
    device = "same-device-1234"
    first = {"name": "Gerard", "device_id": device}
    second = {"name": "Impostor", "device_id": device}
    assert client.post("/api/players", json=first).status_code == 201
    assert client.post("/api/players", json=second).status_code == 409
    assert client.post("/api/players", json=second, headers=admin).status_code == 201


def test_rename(client, make_player):
    player, _ = make_player("Tizona")
    make_player("Pau")
    url = f"/api/players/{player['id']}"
    assert client.put(url, json={"name": "Gerard"}).json()["name"] == "Gerard"
    assert client.put(url, json={"name": "pau"}).status_code == 409


def test_only_admin_deletes_players(client, admin, make_player, make_raid):
    player, character = make_player("Impostor")
    raid_url = f"/api/raids/{make_raid()['id']}"
    body = {"status": "yes", "character_id": character["id"]}
    client.put(f"{raid_url}/signups/{player['id']}", json=body)
    url = f"/api/players/{player['id']}"
    assert client.delete(url).status_code == 403
    assert client.delete(url, headers={"X-Admin-Key": "wrong"}).status_code == 403
    assert client.delete(url, headers=admin).status_code == 204
    assert client.get("/api/players").json() == []
    assert client.get(raid_url).json()["signups"] == []


def test_archived_character_can_come_back(client, make_player):
    player, character = make_player("Gerard")
    assert client.delete(f"/api/characters/{character['id']}").status_code == 204
    assert client.get("/api/players").json()[0]["characters"][0]["is_archived"] is True

    again = client.post(
        f"/api/players/{player['id']}/characters",
        json={"name": character["name"], "wow_class": "mage", "role": "dps"},
    )
    assert again.status_code == 201
    assert again.json()["id"] == character["id"]
    assert again.json()["is_archived"] is False


def test_edit_character(client, make_player):
    _, character = make_player("Gerard")
    body = {"name": "Nuevo", "wow_class": "priest", "role": "healer"}
    response = client.put(f"/api/characters/{character['id']}", json=body)
    assert response.json()["role"] == "healer"


def test_choosing_the_main(client, make_player):
    player, first = make_player("Pau")
    body = {"name": "Otro Mago", "wow_class": "mage", "role": "dps"}
    second = client.post(f"/api/players/{player['id']}/characters", json=body).json()
    for chosen in (first, second):
        found = client.put(f"/api/characters/{chosen['id']}/main").json()["characters"]
        assert [c["id"] for c in found if c["is_main"]] == [chosen["id"]]


def test_two_mains_only_from_the_admin(client, admin, make_player):
    player, first = make_player("Pau")
    _, stranger = make_player("Laia")
    body = {"name": "Otro Mago", "wow_class": "mage", "role": "dps"}
    second = client.post(f"/api/players/{player['id']}/characters", json=body).json()
    url, both = f"/api/players/{player['id']}/mains", [first["id"], second["id"]]
    assert client.put(url, json={"character_ids": both}).status_code == 403
    found = client.put(url, json={"character_ids": both}, headers=admin).json()["characters"]
    assert all(c["is_main"] for c in found)
    for wrong, code in (([], 422), ([*both, stranger["id"]], 422), ([stranger["id"]], 404)):
        assert client.put(url, json={"character_ids": wrong}, headers=admin).status_code == code
    # Whoever chooses a main again goes back to having one
    found = client.put(f"/api/characters/{second['id']}/main").json()["characters"]
    assert [c["id"] for c in found if c["is_main"]] == [second["id"]]
