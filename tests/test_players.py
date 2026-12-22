def test_names_are_unique_ignoring_case(client, make_player):
    make_player("Gerard")
    assert client.post("/api/players", json={"name": "GERARD"}).status_code == 409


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
