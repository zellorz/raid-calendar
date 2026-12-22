"""Read who came and how each boss went from a Warcraft Logs report.

The API is GraphQL: one single URL, and the query says which fields we want. The app identifies
itself with its own credentials (OAuth2 client credentials), so nobody has to log in.
"""

import re
import time
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx

from raid_calendar.core.config import settings

HOST = "https://forever.warcraftlogs.com"
# Only the code is taken from the link, so the server never opens an address typed by someone
REPORT_CODE = re.compile(r"/reports/((?:a:)?[A-Za-z0-9]{8,32})")

QUERY = """
query ($code: String!) {
  reportData {
    report(code: $code) {
      startTime
      fights(killType: Encounters) {
        encounterID startTime endTime kill bossPercentage friendlyPlayers
      }
      masterData { actors(type: "Player") { id name subType } }
    }
  }
}
"""


class LogError(Exception):
    """The log cannot be read. The message explains why."""


@dataclass(frozen=True)
class LogPlayer:
    name: str
    wow_class: str  # lower case, like our WowClass values


@dataclass(frozen=True)
class LogFight:
    """One attempt at a boss, ending in a kill or in a wipe."""

    encounter_id: int
    started_at: datetime
    ended_at: datetime
    is_kill: bool
    boss_percent: float | None  # health left at the end
    players: tuple[LogPlayer, ...]


# The token lasts for a long time, so it is kept in memory and shared by all requests
_token: str | None = None
_token_expires_at = 0.0


def is_configured() -> bool:
    return bool(settings.wcl_client_id and settings.wcl_client_secret)


def _get_token(client: httpx.Client) -> str:
    global _token, _token_expires_at
    if _token is None or time.monotonic() >= _token_expires_at:
        response = client.post(
            f"{HOST}/oauth/token",
            data={"grant_type": "client_credentials"},
            auth=(settings.wcl_client_id or "", settings.wcl_client_secret or ""),
        )
        if response.status_code in (400, 401, 403):
            raise LogError("Warcraft Logs rejected our credentials")
        data = response.raise_for_status().json()
        _token = data["access_token"]
        _token_expires_at = time.monotonic() + data.get("expires_in", 3600) - 60
    return _token


def fetch_fights(url: str) -> list[LogFight]:
    """Return every boss attempt in the report behind a Warcraft Logs link."""
    global _token
    match = REPORT_CODE.search(url)
    if match is None:
        raise LogError("The link is not a report")
    try:
        with httpx.Client(timeout=20) as client:
            response = client.post(
                f"{HOST}/api/v2/client",
                json={"query": QUERY, "variables": {"code": match.group(1)}},
                headers={"Authorization": f"Bearer {_get_token(client)}"},
            )
        if response.status_code == 401:
            _token = None  # ask for a new one next time
            raise LogError("Warcraft Logs rejected our credentials")
        if response.status_code == 429:
            raise LogError("Warcraft Logs limit reached")
        return parse_report(response.raise_for_status().json())
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise LogError("Warcraft Logs is not answering") from error


def parse_report(body: dict) -> list[LogFight]:
    # GraphQL answers 200 even when something is wrong: the problem comes inside "errors"
    report = ((body.get("data") or {}).get("reportData") or {}).get("report")
    if report is None:
        raise LogError("The report does not exist or is private")

    # Fights only carry numbers, and the list of actors says who each number is
    players = {
        actor["id"]: LogPlayer(name=actor["name"], wow_class=(actor["subType"] or "").lower())
        for actor in (report["masterData"] or {}).get("actors") or []
    }

    def moment(milliseconds: int) -> datetime:
        # Fights are timed from the start of the report, in milliseconds
        return datetime.fromtimestamp((report["startTime"] + milliseconds) / 1000, UTC)

    return [
        LogFight(
            encounter_id=fight["encounterID"],
            started_at=moment(fight["startTime"]),
            ended_at=moment(fight["endTime"]),
            is_kill=bool(fight["kill"]),
            boss_percent=fight["bossPercentage"],
            players=tuple(players[i] for i in fight["friendlyPlayers"] or [] if i in players),
        )
        for fight in report["fights"] or []
    ]


def normalize_name(name: str) -> str:
    """Make names comparable: same accents encoding, case and spacing."""
    return " ".join(unicodedata.normalize("NFC", name).casefold().replace("-", " ").split())
