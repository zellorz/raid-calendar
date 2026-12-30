import os
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

INVITE_KEY = "test-invite-key-1234"
ADMIN_KEY = "test-admin-key-12345"

# Must run before the app is imported: env vars take priority over .env
os.environ["POSTGRES_DB"] = "raids_test"
os.environ["INVITE_KEY"] = INVITE_KEY
os.environ["ADMIN_KEY"] = ADMIN_KEY
# No test may call the real Warcraft Logs or Blizzard
os.environ["WCL_CLIENT_ID"] = "test-client"
os.environ["WCL_CLIENT_SECRET"] = "test-secret"
os.environ["DISCORD_BOT_TOKEN"] = ""
os.environ["RAID_HELPER_KEY"] = ""  # nor create events in a real Discord
os.environ["BLIZZARD_CLIENT_ID"] = "test-client"
os.environ["BLIZZARD_CLIENT_SECRET"] = "test-secret"
os.environ["GUILD_NAME"] = "Test Guild"


@pytest.fixture(scope="session", autouse=True)
def create_tables():
    """Create all tables once per test run and drop them at the end."""
    import raid_calendar.models  # noqa: F401
    from raid_calendar.core.db import Base, engine

    # Safety net: never drop tables outside the test database
    if engine.url.database != "raids_test":
        raise RuntimeError(f"Refusing to run tests against database {engine.url.database!r}")

    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture
def db():
    """A session inside a transaction that is rolled back after each test."""
    from raid_calendar.core.db import engine

    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    yield session
    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture(autouse=True)
def no_background(monkeypatch):
    """What runs after answering uses its own database session, out of reach of the tests."""
    from raid_calendar.services import guild, kills, raid_helper

    monkeypatch.setattr(guild, "refresh", lambda: None)
    monkeypatch.setattr(kills, "refresh_kills", lambda: None)
    monkeypatch.setattr(raid_helper, "refresh", lambda raid_id=None: None)


@pytest.fixture(autouse=True)
def week_of_the_tests(monkeypatch):
    """The raids of the tests are in the week of 2026-12-23. For them, it is always that week."""
    from raid_calendar.core import weeks

    now = datetime(2026, 12, 24, 12, tzinfo=UTC)
    monkeypatch.setattr(weeks, "utc_now", lambda: now)


@pytest.fixture
def anonymous(db):
    """API client without the invite key."""
    from raid_calendar.core.db import get_db
    from raid_calendar.main import app

    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def client(anonymous):
    """API client of someone who opened the invite link."""
    anonymous.headers["X-Invite-Key"] = INVITE_KEY
    return anonymous


@pytest.fixture
def admin():
    """Headers that turn a request into an admin one."""
    return {"X-Admin-Key": ADMIN_KEY}


@pytest.fixture
def make_player(client):
    """Create a player with one character and return both."""

    def make(name: str, role: str = "dps") -> tuple[dict, dict]:
        player = client.post(
            "/api/players", json={"name": name, "device_id": f"device-of-{name}".ljust(16)}
        )
        player = player.json()
        character = client.post(
            f"/api/players/{player['id']}/characters",
            json={"name": f"{name}char", "wow_class": "druid", "role": role},
        ).json()
        return player, character

    return make


@pytest.fixture
def make_raid(client, admin):
    """As the admin, who can also create them in the past."""

    def make(starts_at: str = "2026-12-26T21:30", instance: str = "barrow_deeps") -> dict:
        body = {"instance": instance, "dates": [starts_at]}
        response = client.post("/api/raids", json=body, headers=admin)
        assert response.status_code == 201, response.text
        return response.json()[0]

    return make
