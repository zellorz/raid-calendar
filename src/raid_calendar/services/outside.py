"""The numbers of our characters in raids with other people, for their evolution.

Looking for the saves already tells in which logs each one appears. Here those logs are read, a few
at a time, because Warcraft Logs only lets us ask so much every hour. Our own raids never use this.
"""

import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.core.instances import ENCOUNTERS
from raid_calendar.core.weeks import week_start_of
from raid_calendar.models import BossPull, OutsideLog, OutsidePerformance, Performance, Raid
from raid_calendar.services.performances import SETTLED, get_character_ids, read_rankings
from raid_calendar.services.warcraft_logs import (
    LogError,
    SeenKill,
    ask_rankings,
    normalize_name,
)

logger = logging.getLogger("uvicorn.error")

BATCH = 4  # logs read at once
BATCH_EVERY = timedelta(minutes=10)

_next_batch = datetime.min.replace(tzinfo=UTC)


def note_kills(db: Session, kills: list[SeenKill], is_new: bool) -> None:
    """Remember the logs where a character appears, to read them later. The ones that were read
    before are read again if there is something new in them, or for a character that is new here."""
    reports: dict[str, dict[str, datetime]] = {}
    for kill in kills:
        if kill.encounter_id in ENCOUNTERS:
            reports.setdefault(kill.report, {})[str(kill.fight_id)] = kill.killed_at
    ours = set(db.scalars(select(BossPull.report).where(BossPull.report.in_(reports))))
    for code, found in reports.items():
        if code in ours:
            continue
        log = db.get(OutsideLog, code)
        if log is None:
            log = OutsideLog(code=code, kills={}, last_kill_at=max(found.values()))
            db.add(log)
        moments = {fight: moment.isoformat() for fight, moment in found.items()}
        if is_new or moments.keys() - log.kills.keys():
            log.kills = log.kills | moments
            log.last_kill_at = max(log.last_kill_at, *found.values())
            log.read_at = None


def fill_outside(db: Session) -> None:
    """Read some of the logs that are pending, starting with the latest ones. All of them are read
    once more a day later, when the parses hardly move."""
    global _next_batch
    now = datetime.now(UTC)
    if now < _next_batch:
        return
    was_early = OutsideLog.read_at < OutsideLog.last_kill_at + SETTLED
    pending = (
        select(OutsideLog)
        .where(
            or_(
                OutsideLog.read_at.is_(None),
                was_early & (OutsideLog.last_kill_at < now - SETTLED),
            )
        )
        .order_by(OutsideLog.last_kill_at.desc())
        .limit(BATCH)
    )
    logs = db.scalars(pending).all()
    if not logs:
        return
    _next_batch = now + BATCH_EVERY
    for log in logs:
        code = log.code
        try:
            read_log(db, log)
        except LogError as error:  # maybe the limit: it stays pending, and so do the rest
            db.rollback()
            logger.warning("Could not read the outside log %s: %s", code, error)
            return
        except (KeyError, TypeError, AttributeError) as error:
            db.rollback()  # it would fail again and again, so it counts as read
            logger.warning("The outside log %s is not as expected: %r", code, error)
        log.read_at = now
        db.commit()


def read_log(db: Session, log: OutsideLog) -> None:
    damage = ask_rankings(log.code, "default")
    fights = read_rankings(damage, ask_rankings(log.code, "hps"))
    encounters = {fight["fightID"]: fight["encounter"]["id"] for fight in damage.get("data") or []}
    characters = get_character_ids(db)
    count = 0
    for number, moment in log.kills.items():
        fight_id = int(number)
        if fight_id not in fights or encounters[fight_id] not in ENCOUNTERS:
            continue
        instance, boss = ENCOUNTERS[encounters[fight_id]]
        killed_at = datetime.fromisoformat(moment)
        for parse in fights[fight_id].parses:
            if character_id := characters.get(normalize_name(parse.name)):
                values = {
                    "instance": instance,
                    "killed_at": killed_at,
                    "report": log.code,
                    "fight_id": fight_id,
                    "role": parse.role,
                    "amount": parse.amount,
                    "percent": parse.percent,
                }
                key = {"character_id": character_id, "week": week_start_of(killed_at), "boss": boss}
                db.execute(
                    insert(OutsidePerformance)
                    .values(key | values)
                    .on_conflict_do_update(index_elements=list(key), set_=values)
                )
                count += 1
    logger.info("Found %s performances in the outside log %s", count, log.code)


def get_outside(db: Session, character_id: int) -> list[OutsidePerformance]:
    """Without the kills that were with us: someone else can have recorded the same night."""
    with_us = {
        (week_start_of(starts_at), boss)
        for starts_at, boss in db.execute(
            select(Raid.starts_at, Performance.boss)
            .join(Performance, Performance.raid_id == Raid.id)
            .where(Performance.character_id == character_id)
        )
    }
    rows = db.scalars(select(OutsidePerformance).filter_by(character_id=character_id))
    return [row for row in rows if (row.week, row.boss) not in with_us]
