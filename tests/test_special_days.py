"""Days with something to say about them."""

from io import BytesIO

from PIL import Image

URL = "/api/special-days/2026-12-24"
DAY = {"title": "Nochebuena", "message": "Hoy no hay raid", "color": "#c0392b"}


def picture(width: int = 1200, height: int = 900) -> bytes:
    content = BytesIO()
    Image.new("RGB", (width, height), "#0a5c36").save(content, "WEBP")
    return content.getvalue()


def in_week(client, week: str = "2026-12-23") -> list[dict]:
    return client.get(f"/api/weeks/{week}").json()["special_days"]


def test_only_the_admin_writes_them(client, admin):
    assert client.put(URL, json=DAY).status_code == 403
    assert client.put(URL, json=DAY, headers=admin).status_code == 200
    assert in_week(client) == [DAY | {"day": "2026-12-24", "picture_id": None}]
    assert in_week(client, "2026-12-30") == []
    assert client.put(f"{URL}/picture", content=picture()).status_code == 403
    assert client.delete(URL).status_code == 403
    assert client.delete(URL, headers=admin).status_code == 204
    assert in_week(client) == []


def test_picture(client, admin):
    headers = admin | {"Content-Type": "image/webp"}
    assert client.put(f"{URL}/picture", content=picture(), headers=headers).status_code == 404
    client.put(URL, json=DAY, headers=admin)
    saved = client.put(f"{URL}/picture", content=picture(), headers=headers).json()
    response = client.get(f"/api/pictures/{saved['picture_id']}")
    with Image.open(BytesIO(response.content)) as image:
        assert image.size == (600, 1250)  # always the same shape, whatever arrives

    # Changing the text keeps it, unless asked otherwise
    client.put(URL, json=DAY | {"title": "Navidad"}, headers=admin)
    assert in_week(client)[0]["picture_id"] == saved["picture_id"]
    client.put(URL, json=DAY | {"keep_picture": False}, headers=admin)
    assert in_week(client)[0]["picture_id"] is None


def test_what_is_not_a_picture(client, admin):
    headers = admin | {"Content-Type": "image/webp"}
    client.put(URL, json=DAY, headers=admin)
    for content in (b"", b"<svg></svg>", picture(3000, 3000)):
        response = client.put(f"{URL}/picture", content=content, headers=headers)
        assert response.status_code == 422, response.text
    assert client.put(URL, json=DAY | {"color": "red"}, headers=admin).status_code == 422
