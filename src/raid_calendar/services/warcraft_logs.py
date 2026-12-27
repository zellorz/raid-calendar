"""Read who came and how each boss went from a Warcraft Logs report.

The API is GraphQL: one single URL, and the query says which fields we want. The app identifies
itself with its own credentials (OAuth2 client credentials), so nobody has to log in.
"""

import logging
import re
import time
import unicodedata
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx

from raid_calendar.core.config import settings
from raid_calendar.models.enums import Role, WowClass

logger = logging.getLogger("uvicorn.error")

HOST = "https://forever.warcraftlogs.com"
DEFAULT_RULESET = "pvp"  # for characters without a sheet, which is what tells the ruleset
# Only the code is taken from the link, so the server never opens an address typed by someone
REPORT_CODE = re.compile(r"/reports/((?:a:)?[A-Za-z0-9]{8,32})")

QUERY = """
query ($code: String!) {
  reportData {
    report(code: $code) {
      startTime
      fights(killType: Encounters) {
        id encounterID startTime endTime kill bossPercentage friendlyPlayers
      }
      masterData { actors(type: "Player") { id name subType } }
    }
  }
}
"""

# Asked separately, so that a problem with the roles never spoils the rest
ROLES_QUERY = """
query ($code: String!, $fights: [Int]) {
  reportData { report(code: $code) { playerDetails(fightIDs: $fights) } }
}
"""

# Only the kills have rankings. The answer is JSON, not fields that we can choose
RANKINGS_QUERY = """
query ($code: String!, $metric: ReportRankingMetricType) {
  reportData { report(code: $code) { rankings(compare: Parses, playerMetric: $metric) } }
}
"""

# Every death in those fights, wipes included
DEATHS_QUERY = """
query ($code: String!, $fights: [Int]) {
  reportData { report(code: $code) { table(dataType: Deaths, fightIDs: $fights) } }
}
"""

# Whatever we want to know about a character, and how much of the hour is gone
CHARACTER_QUERY = """
query ($name: String!, $ruleset: String!) {
  rateLimitData { limitPerHour pointsSpentThisHour }
  characterData {
    character(name: $name, serverSlug: $ruleset, serverRegion: "eu") { %s }
  }
}
"""

# The latest logs where a character appears, whoever recorded them
LOGS_QUERY = """
query ($name: String!, $ruleset: String!) {
  rateLimitData { limitPerHour pointsSpentThisHour }
  characterData {
    character(name: $name, serverSlug: $ruleset, serverRegion: "eu") {
      recentReports(limit: 20) {
        data {
          code startTime
          fights(killType: Encounters) {
            id encounterID startTime endTime kill bossPercentage friendlyPlayers
          }
          masterData { actors(type: "Player") { id name subType } }
        }
      }
    }
  }
}
"""


class LogError(Exception):
    """The log cannot be read. The message explains why."""


@dataclass(frozen=True)
class LogPlayer:
    id: int  # only valid inside its report
    name: str
    wow_class: str  # lower case, like our WowClass values


@dataclass(frozen=True)
class LogFight:
    """One attempt at a boss, ending in a kill or in a wipe."""

    id: int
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


def _ask(query: str, **variables) -> dict:
    global _token
    try:
        with httpx.Client(timeout=20) as client:
            response = client.post(
                f"{HOST}/api/v2/client",
                json={"query": query, "variables": variables},
                headers={"Authorization": f"Bearer {_get_token(client)}"},
            )
        if response.status_code == 401:
            _token = None  # ask for a new one next time
            raise LogError("Warcraft Logs rejected our credentials")
        if response.status_code == 429:
            raise LogError("Warcraft Logs limit reached")
        return response.raise_for_status().json()
    except (httpx.HTTPError, ValueError, KeyError) as error:
        raise LogError("Warcraft Logs is not answering") from error


def report_code(url: str) -> str:
    match = REPORT_CODE.search(url)
    if match is None:
        raise LogError("The link is not a report")
    return match.group(1)


def report_url(code: str) -> str:
    return f"{HOST}/reports/{code}"


def fight_url(code: str, fight_id: int | None) -> str:
    return report_url(code) + (f"?fight={fight_id}" if fight_id is not None else "")


def fetch_fights(url: str) -> list[LogFight]:
    """Return every boss attempt in the report behind a Warcraft Logs link."""
    try:
        return parse_report(_ask(QUERY, code=report_code(url)))
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise LogError("Warcraft Logs is not answering") from error


def fetch_roles(url: str, fight_ids: list[int]) -> dict[int, Role]:
    """Return the role of each player in those fights, or nothing if the log doesn't say it."""
    try:
        return parse_roles(_ask(ROLES_QUERY, code=report_code(url), fights=fight_ids))
    except (LogError, ValueError, KeyError, TypeError, AttributeError) as error:
        logger.warning("Could not read the roles of a log: %r", error)
        return {}


def fetch_logs(name: str, ruleset: str) -> tuple[dict[str, list[LogFight]], float]:
    """Return the latest logs where a character appears, by their code, and the part of the points
    of this hour that is gone."""
    try:
        data = _ask(LOGS_QUERY, name=name, ruleset=ruleset).get("data") or {}
        limit = data.get("rateLimitData")
        spent = limit["pointsSpentThisHour"] / limit["limitPerHour"] if limit else 0
        character = (data.get("characterData") or {}).get("character")
        if character is None:  # never seen in a log
            return {}, spent
        reports = (character["recentReports"] or {}).get("data") or []
        return {report["code"]: parse_fights(report) for report in reports}, spent
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise LogError("Warcraft Logs is not answering") from error


def fetch_owners(codes: list[str]) -> dict[str, str | None]:
    """The name of the account that uploaded each log. It is only an extra, so it goes alone."""
    fields = " ".join(
        f'r{n}: report(code: "{code}") {{ owner {{ name }} }}' for n, code in enumerate(codes)
    )
    try:
        found = _ask(f"{{ reportData {{ {fields} }} }}")["data"]["reportData"]
        return {
            code: ((found.get(f"r{n}") or {}).get("owner") or {}).get("name")
            for n, code in enumerate(codes)
        }
    except (LogError, ValueError, KeyError, TypeError, AttributeError) as error:
        logger.warning("Could not read who recorded some logs: %r", error)
        return {}


def ask_rankings(code: str, metric: str) -> dict:
    """What everyone did in each kill, and how it compares with the rest of the world."""
    body = _ask(RANKINGS_QUERY, code=code, metric=metric)
    report = ((body.get("data") or {}).get("reportData") or {}).get("report")
    if report is None:
        raise LogError("The report does not exist or is private")
    return report["rankings"] or {}


def ask_character(name: str, ruleset: str, fields: str) -> tuple[dict, float]:
    """The fields of a character, and the part of the points of this hour that is gone."""
    data = _ask(CHARACTER_QUERY % fields, name=name, ruleset=ruleset).get("data") or {}
    limit = data.get("rateLimitData")
    if limit is None:
        raise LogError("Warcraft Logs is not answering")
    character = (data.get("characterData") or {}).get("character")
    return character or {}, limit["pointsSpentThisHour"] / limit["limitPerHour"]


def count_deaths(code: str, fight_ids: list[int]) -> Counter[int] | None:
    """How many times someone of the group died in each fight, or nothing if it is not known."""
    try:
        body = _ask(DEATHS_QUERY, code=code, fights=fight_ids)
        entries = body["data"]["reportData"]["report"]["table"]["data"]["entries"]
        # Each entry says the class of who died. Pets and guards come too, with other words
        return Counter(
            entry["fight"] for entry in entries if entry["type"].lower() in set(WowClass)
        )
    except (LogError, ValueError, KeyError, TypeError, AttributeError) as error:
        logger.warning("Could not read the deaths of a log: %r", error)
        return None


def parse_roles(body: dict) -> dict[int, Role]:
    details = body["data"]["reportData"]["report"]["playerDetails"]
    while "data" in details or "playerDetails" in details:  # the lists come wrapped
        details = details.get("data") or details["playerDetails"]
    roles: dict[int, Role] = {}
    for key, role in [("tanks", Role.TANK), ("healers", Role.HEALER), ("dps", Role.DPS)]:
        for player in details.get(key) or []:
            # Someone in two lists changed role between bosses
            roles[player["id"]] = Role.FLEX if player["id"] in roles else role
    if not roles:
        logger.warning("The log has no roles. Fields received: %s", list(details))
    return roles


def parse_report(body: dict) -> list[LogFight]:
    # GraphQL answers 200 even when something is wrong: the problem comes inside "errors"
    report = ((body.get("data") or {}).get("reportData") or {}).get("report")
    if report is None:
        raise LogError("The report does not exist or is private")
    return parse_fights(report)


def parse_fights(report: dict) -> list[LogFight]:
    # Fights only carry numbers, and the list of actors says who each number is
    players = {
        actor["id"]: LogPlayer(
            id=actor["id"], name=actor["name"], wow_class=(actor["subType"] or "").lower()
        )
        for actor in (report["masterData"] or {}).get("actors") or []
    }

    def moment(milliseconds: int) -> datetime:
        # Fights are timed from the start of the report, in milliseconds
        return datetime.fromtimestamp((report["startTime"] + milliseconds) / 1000, UTC)

    return [
        LogFight(
            id=fight["id"],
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


# Letters that have no accent to remove, but people type without the stroke
PLAIN_LETTERS = str.maketrans({"ø": "o", "ł": "l", "đ": "d", "ð": "d", "æ": "ae", "œ": "oe"})


def loose_name(name: str) -> str:
    """Like normalize_name, but also ignoring accents. Good for suggestions, not for certainty."""
    letters = unicodedata.normalize("NFKD", normalize_name(name).translate(PLAIN_LETTERS))
    return "".join(letter for letter in letters if not unicodedata.combining(letter))
