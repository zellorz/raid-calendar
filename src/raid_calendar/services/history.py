"""Every kill of our characters that is in Warcraft Logs, with us or with anyone.

First we ask how many times each boss has died, which is cheap, and then only for the bosses where
there is something new. Warcraft Logs lets us ask up to some points per hour, and says in each
answer how many are gone, so the ones that nobody is waiting for stop well before the limit.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.core.instances import ENCOUNTERS
from raid_calendar.core.weeks import week_start_of
from raid_calendar.models import (
    Character,
    CharacterSheet,
    LoggedKill,
    Performance,
    Raid,
    Role,
    WowClass,
)
from raid_calendar.services.warcraft_logs import DEFAULT_RULESET, LogError, ask_character

logger = logging.getLogger("uvicorn.error")

ZONES = (3001, 3002, 3003)  # Onyxia, Hyjal and Barrow
CHECK_EVERY = timedelta(hours=6)
VISIT_EVERY = timedelta(minutes=30)  # when someone opens the page of the character
SETTLED = timedelta(days=1)  # the parses move a bit in the first hours
BUDGET = 0.6  # part of the points of the hour for what nobody is waiting for
REST = timedelta(minutes=15)

HEALERS = {"Holy", "Discipline", "Restoration"}
TANKS = {"Protection", "Guardian", "Warden"}

_rest_until = datetime.min.replace(tzinfo=UTC)


def save_points(spent: float) -> None:
    """Leave some for the logs that people add by hand."""
    global _rest_until
    if spent > BUDGET:
        _rest_until = datetime.now(UTC) + REST


def is_resting() -> bool:
    return datetime.now(UTC) < _rest_until


def role_of(character: Character, spec: str) -> Role:
    if spec in HEALERS:
        return Role.HEALER
    # A bear and a cat have the same talents, so there we trust what the person says
    is_bear = character.wow_class == WowClass.DRUID and spec == "Feral"
    if spec in TANKS or (is_bear and character.role == Role.TANK):
        return Role.TANK
    return Role.DPS


def ask(character: Character, ruleset: str, fields: list[str]) -> dict:
    """Ask for several things of a character at once. Each field comes with its own name."""
    found, spent = ask_character(character.name, ruleset, " ".join(fields))
    save_points(spent)
    return found


def ask_ranks(character: Character, ruleset: str, bosses: list[int], metric: str) -> dict:
    fields = [f"b{n}: encounterRankings(encounterID: {n}, metric: {metric})" for n in bosses]
    found = ask(character, ruleset, fields) if fields else {}
    return {n: (found.get(f"b{n}") or {}).get("ranks") or [] for n in bosses}


def read_history(db: Session, character: Character, now: datetime) -> None:
    """Bring what is new of one character."""
    sheet = db.get(CharacterSheet, character.id)
    ruleset = ((sheet.data if sheet else None) or {}).get("ruleset") or DEFAULT_RULESET
    zones = ask(character, ruleset, [f"z{zone}: zoneRankings(zoneID: {zone})" for zone in ZONES])
    totals = {
        entry["encounter"]["id"]: entry["totalKills"]
        for zone in zones.values()
        for entry in (zone or {}).get("rankings") or []
        if entry["encounter"]["id"] in ENCOUNTERS
    }
    query = (
        select(LoggedKill.boss, func.count(), func.max(LoggedKill.killed_at))
        .where(LoggedKill.character_id == character.id)
        .group_by(LoggedKill.boss)
    )
    saved = {boss: (count, last) for boss, count, last in db.execute(query)}
    checked_at = character.history_at

    def has_news(encounter_id: int) -> bool:
        count, last = saved.get(ENCOUNTERS[encounter_id][1], (0, None))
        is_fresh = last is not None and checked_at is not None and checked_at < last + SETTLED
        return bool(totals[encounter_id]) and (count != totals[encounter_id] or is_fresh)

    bosses = [encounter_id for encounter_id in totals if has_news(encounter_id)]
    damage = ask_ranks(character, ruleset, bosses, "dps")
    # That is damage for everyone. For the healers, their healing
    healed = [n for n in bosses if any(rank["spec"] in HEALERS for rank in damage[n])]
    healing = {
        (rank["report"]["code"], rank["report"]["fightID"]): rank
        for ranks in ask_ranks(character, ruleset, healed, "hps").values()
        for rank in ranks
    }
    for encounter_id, ranks in damage.items():
        instance, boss = ENCOUNTERS[encounter_id]
        for rank in ranks:
            key = (rank["report"]["code"], rank["report"]["fightID"])
            role = role_of(character, rank["spec"])
            if role == Role.HEALER:
                rank = healing.get(key)
                if rank is None:
                    continue
            values = {
                "instance": instance,
                "boss": boss,
                "killed_at": datetime.fromtimestamp(
                    (rank["startTime"] + rank["duration"]) / 1000, UTC
                ),
                "role": role,
                "amount": rank["amount"],
                "percent": rank["rankPercent"],
            }
            db.execute(
                insert(LoggedKill)
                .values(character_id=character.id, report=key[0], fight_id=key[1], **values)
                .on_conflict_do_update(
                    index_elements=["character_id", "report", "fight_id"], set_=values
                )
            )
    if bosses:
        logger.info("Read the history of %s in %s bosses", character.name, len(bosses))
    character.history_at = now


def refresh_history(db: Session, character: Character) -> None:
    """If it was some time ago. An error only means that we keep what we had."""
    now = datetime.now(UTC)
    if character.history_at and now - character.history_at < VISIT_EVERY:
        return
    character_id, name = character.id, character.name
    try:
        read_history(db, character, now)
    except (LogError, KeyError, TypeError, AttributeError) as error:
        db.rollback()
        logger.warning("Could not read the history of %s: %r", name, error)
        # The first time stays pending. After that, there is something to show meanwhile
        if isinstance(error, LogError):
            return
        db.get(Character, character_id).history_at = now
    db.commit()


def fill_histories(db: Session) -> None:
    """The ones that are older, while there are points left in this hour."""
    old = (
        select(Character)
        .where(
            ~Character.is_archived,
            Character.may_raid(),
            or_(
                Character.history_at.is_(None),
                Character.history_at < datetime.now(UTC) - CHECK_EVERY,
            ),
        )
        .order_by(Character.history_at.nulls_first())
    )
    for character in db.scalars(old).all():
        if is_resting():
            return
        refresh_history(db, character)


def get_history(db: Session, character_id: int) -> list[LoggedKill]:
    """The kills that are not in our raids. A boss dies once per week for each character, so one
    that we have that week is the same, even if it is from the log of someone else."""
    with_us = {
        (week_start_of(starts_at), boss)
        for starts_at, boss in db.execute(
            select(Raid.starts_at, Performance.boss)
            .join(Performance, Performance.raid_id == Raid.id)
            .where(Performance.character_id == character_id)
        )
    }
    rows = db.scalars(
        select(LoggedKill).filter_by(character_id=character_id).order_by(LoggedKill.killed_at)
    )
    found = {}
    for row in rows:
        found.setdefault((week_start_of(row.killed_at), row.boss), row)
    return [row for key, row in found.items() if key not in with_us]
