"""Find out what each character has killed, also in raids outside the group."""

import logging
from datetime import UTC, datetime, timedelta
from threading import Lock

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.core.db import SessionLocal
from raid_calendar.core.instances import INSTANCES, Instance
from raid_calendar.core.weeks import WEEK, week_start_of
from raid_calendar.models import Character, CharacterKill, CharacterSheet
from raid_calendar.services.warcraft_logs import LogError, fetch_kills, is_configured

logger = logging.getLogger("uvicorn.error")

CHECK_EVERY = timedelta(minutes=30)
DEFAULT_RULESET = "pvp"  # for characters without a sheet, which is what tells the ruleset

ENCOUNTERS: dict[int, tuple[Instance, str]] = {
    encounter_id: (instance, boss)
    for instance, info in INSTANCES.items()
    for encounter_id, boss in info.encounters.items()
}

_refreshing = Lock()


def add_kill(
    db: Session,
    character_id: int,
    instance: Instance,
    boss: str,
    killed_at: datetime,
    report: str | None = None,
) -> None:
    """Write down a kill. Finding it again changes nothing, except if now we have the log."""
    query = insert(CharacterKill).values(
        character_id=character_id,
        week=week_start_of(killed_at),
        instance=instance,
        boss=boss,
        report=report,
    )
    db.execute(
        query.on_conflict_do_update(
            index_elements=["character_id", "week", "instance", "boss"],
            set_={"report": func.coalesce(CharacterKill.report, query.excluded.report)},
        )
    )


def check_character(db: Session, character: Character) -> None:
    sheet = db.get(CharacterSheet, character.id)
    ruleset = (sheet.data or {}).get("ruleset") if sheet else None
    oldest = week_start_of(datetime.now(UTC)) - WEEK  # only this week and the one before
    for kill in fetch_kills(character.name, ruleset or DEFAULT_RULESET):
        if kill.encounter_id in ENCOUNTERS and week_start_of(kill.killed_at) >= oldest:
            instance, boss = ENCOUNTERS[kill.encounter_id]
            add_kill(db, character.id, instance, boss, kill.killed_at, kill.report)


def refresh_kills() -> None:
    """Look for new kills of everyone. It runs after answering, so nobody waits for it."""
    if not is_configured() or not _refreshing.acquire(blocking=False):
        return
    try:
        with SessionLocal() as db:
            refresh_old(db)
    except Exception:
        logger.exception("Could not look for kills in Warcraft Logs")
    finally:
        _refreshing.release()


def refresh_old(db: Session) -> None:
    now = datetime.now(UTC)
    last_check = Character.logs_checked_at
    old = select(Character).where(
        ~Character.is_archived, or_(last_check.is_(None), last_check < now - CHECK_EVERY)
    )
    for character in db.scalars(old).all():
        try:
            check_character(db, character)
        except LogError as error:
            logger.warning("No kills of %s from Warcraft Logs: %s", character.name, error)
        character.logs_checked_at = now  # also after an error, to not insist
        db.commit()
