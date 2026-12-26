"""How much damage or healing each character did in each boss, from the logs of our raids.

It is for people to see how they improve, not to compare them with each other. That is why the
amount goes first: the parse of Warcraft Logs is a position among everyone who plays that spec, and
it goes down when the others get better gear.
"""

import logging
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from raid_calendar.models import Character, Performance, Raid, Role
from raid_calendar.services.warcraft_logs import (
    LogError,
    ask_rankings,
    count_deaths,
    normalize_name,
)

logger = logging.getLogger("uvicorn.error")

ASK_AGAIN = timedelta(hours=1)
SETTLED = timedelta(days=1)  # the parses move a bit in the first hours
GIVE_UP = timedelta(days=3)  # a log that has no rankings by then will not have them
ROLES = {"tanks": Role.TANK, "healers": Role.HEALER, "dps": Role.DPS}

_asked: dict[int, datetime] = {}  # when we looked at each raid, to rest after an error


@dataclass(frozen=True)
class Parse:
    name: str
    role: Role
    amount: float
    percent: float | None


@dataclass(frozen=True)
class RankedFight:
    speed_percent: float | None
    parses: list[Parse]


def read_rankings(damage: dict, healing: dict) -> dict[int, RankedFight]:
    """The kills of a report by the number of the fight. Healers count by their healing, which
    comes in another answer, and the rest by their damage."""
    healers = {
        (fight["fightID"], player["name"]): player
        for fight in healing.get("data") or []
        for player in fight["roles"]["healers"]["characters"]
    }
    fights = {}
    for fight in damage.get("data") or []:
        parses = []
        for group, role in ROLES.items():
            for player in (fight["roles"].get(group) or {}).get("characters") or []:
                if role == Role.HEALER:
                    player = healers.get((fight["fightID"], player["name"]))
                if player:
                    parse = Parse(
                        player["name"], role, player["amount"] or 0, player.get("rankPercent")
                    )
                    parses.append(parse)
        fights[fight["fightID"]] = RankedFight(
            (fight.get("speed") or {}).get("rankPercent"), parses
        )
    return fights


def is_pending(raid: Raid, now: datetime) -> bool:
    if raid.id in _asked and now - _asked[raid.id] < ASK_AGAIN:
        return False
    if raid.performances_at is None:
        return True
    settled_at = raid.starts_at + SETTLED
    if raid.performances_at < settled_at <= now:
        return True
    return not raid.performances and now < raid.starts_at + GIVE_UP


def fill_performances(db: Session) -> None:
    """Read the raids with a log that we have not read yet."""
    now = datetime.now(UTC)
    with_log = select(Raid).where(Raid.pulls.any(is_kill=True), ~Raid.is_live)
    for raid in db.scalars(with_log.order_by(Raid.starts_at.desc())).all():
        if not is_pending(raid, now):
            continue
        _asked[raid.id] = now
        try:
            read_raid(db, raid)
        except (LogError, KeyError, TypeError, AttributeError) as error:
            db.rollback()
            logger.warning("No performances of raid %s: %r", raid.id, error)
            continue
        raid.performances_at = now
        db.commit()


def save_deaths(raid: Raid, pulls: dict[str, dict[int, str]]) -> None:
    """Add up who died in each boss, wipes included. With one log missing, nothing is saved: the
    total would be false."""
    deaths = Counter()  # by boss
    for report, bosses in pulls.items():
        found = count_deaths(report, list(bosses))
        if found is None:
            return
        for number, boss in bosses.items():
            deaths[boss] += found[number]
    for log in raid.boss_logs:
        log.deaths = deaths[log.boss]
    raid.deaths = deaths.total()


def get_character_ids(db: Session) -> dict[str, int]:
    """By name, to find them in the logs."""
    ids = {}
    for character in db.scalars(select(Character).order_by(Character.is_archived.desc())):
        ids[normalize_name(character.name)] = character.id  # the active one wins
    return ids


def read_raid(db: Session, raid: Raid) -> None:
    kills = defaultdict(dict)  # report -> number of the fight -> boss
    pulls = defaultdict(dict)  # the same, with the wipes
    for pull in raid.pulls:
        if pull.fight_id is None:
            continue
        pulls[pull.report][pull.fight_id] = pull.boss
        if pull.is_kill:
            kills[pull.report][pull.fight_id] = pull.boss

    characters = get_character_ids(db)
    found: dict[tuple[str, int], Performance] = {}
    logs = {log.boss: log for log in raid.boss_logs}
    for report, bosses in kills.items():
        fights = read_rankings(ask_rankings(report, "default"), ask_rankings(report, "hps"))
        for number, boss in bosses.items():
            if number not in fights:
                continue
            if boss in logs:
                logs[boss].speed_percent = fights[number].speed_percent
            for parse in fights[number].parses:
                if character_id := characters.get(normalize_name(parse.name)):
                    found[boss, character_id] = Performance(
                        raid_id=raid.id,
                        boss=boss,
                        character_id=character_id,
                        role=parse.role,
                        amount=parse.amount,
                        percent=parse.percent,
                    )
    save_deaths(raid, pulls)
    if not found:  # an empty answer never removes what we had
        return
    db.execute(delete(Performance).where(Performance.raid_id == raid.id))
    db.expire(raid, ["performances"])
    db.add_all(found.values())
    logger.info("Found %s performances in raid %s", len(found), raid.id)
