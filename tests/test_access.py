import pytest

from raid_calendar.core.config import settings


def test_health_is_public(anonymous):
    assert anonymous.get("/api/health").json() == {"status": "ok"}


@pytest.mark.parametrize("path", ["/api/meta", "/api/players", "/api/weeks/current"])
def test_api_needs_the_invite_key(anonymous, path):
    assert anonymous.get(path).status_code == 401
    assert anonymous.get(path, headers={"X-Invite-Key": "wrong"}).status_code == 401


def test_frontend_is_served_without_leaking_files(anonymous, tmp_path, monkeypatch):
    (tmp_path / "dist").mkdir()
    (tmp_path / "dist" / "index.html").write_text("the app")
    (tmp_path / "secret.txt").write_text("secret")
    monkeypatch.setattr(settings, "frontend_dir", str(tmp_path / "dist"))
    assert anonymous.get("/raid/12").text == "the app"
    assert anonymous.get("/%2e%2e/secret.txt").text == "the app"
    assert anonymous.get("/api/unknown").status_code == 404
