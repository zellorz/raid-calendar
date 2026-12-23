import pytest

from raid_calendar.api.routes import invite
from raid_calendar.core.config import Settings, settings


@pytest.fixture(autouse=True)
def word(monkeypatch):
    monkeypatch.setattr(settings, "invite_word", "murlocs")
    invite._failures.clear()


def test_the_word_gives_the_key(anonymous):
    assert anonymous.get("/api/invite/Murlocs").json() == {"key": settings.invite_key}
    assert anonymous.get("/api/invite/other").status_code == 404


def test_words_cannot_be_guessed_by_trying(anonymous):
    for _ in range(invite.MAX_FAILURES):
        assert anonymous.get("/api/invite/other").status_code == 404
    assert anonymous.get("/api/invite/murlocs").status_code == 429


def test_disabled(anonymous, monkeypatch):
    monkeypatch.setattr(settings, "invite_word", None)
    assert anonymous.get("/api/invite/none").status_code == 404


@pytest.mark.parametrize("word", ["saves", "abc", "With Spaces"])
def test_wrong_words(word):
    with pytest.raises(ValueError, match="invite_word"):
        Settings(invite_word=word)
