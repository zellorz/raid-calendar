"""Find out what each character has killed, also in raids outside the group."""

import logging
from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from math import ceil
from threading import Lock

from sqlalchemy import select
from sqlalchemy.orm import Session

from raid_calendar.core.db import SessionLocal
from raid_calendar.core.instances import ENCOUNTERS
from raid_calendar.core.weeks import WEEK, week_start_of
from raid_calendar.models import BossPull, Character, CharacterSheet, LogOwner, Raid, SeenLog
from raid_calendar.services import raid_helper
from raid_calendar.services.history import fill_histories, is_resting, save_points
from raid_calendar.services.log_import import match_log
from raid_calendar.services.outings import refresh_live, save_log, update_raids
from raid_calendar.services.performances import fill_performances
from raid_calendar.services.saves import add_kill
from raid_calendar.services.warcraft_logs import (
    DEFAULT_RULESET,
    REPORT_CODE,
    LogError,
    LogFight,
    fetch_fights,
    fetch_logs,
    fetch_owners,
    is_configured,
    normalize_name,
    report_url,
)

logger = logging.getLogger("uvicorn.error")

CHECK_EVERY = timedelta(minutes=30)  # each character
LOOK_EVERY = timedelta(minutes=5)
WAIT = timedelta(minutes=3)  # between two times that someone asks for the same character

_refreshing = Lock()
_next_look = datetime.min.replace(tzinfo=UTC)
_asked_fights: dict[str, datetime] = {}  # when we looked for the fights of each report


def check_character(db: Session, character: Character) -> None:
    """Save the logs where it appears, and what it has killed in them."""
    sheet = db.get(CharacterSheet, character.id)
    ruleset = (sheet.data or {}).get("ruleset") if sheet else None
    logs, spent = fetch_logs(character.name, ruleset or DEFAULT_RULESET)
    save_points(spent)
    oldest = week_start_of(datetime.now(UTC)) - WEEK  # only this week and the one before
    name = normalize_name(character.name)
    for report, fights in logs.items():
        # The same log can have fights where this character was not there
        here = [
            fight
            for fight in fights
            if fight.encounter_id in ENCOUNTERS
            and any(normalize_name(player.name) == name for player in fight.players)
        ]
        if not here:
            continue
        save_log(db, report, fights)
        for fight in here:
            if fight.is_kill and week_start_of(fight.ended_at) >= oldest:
                instance, boss = ENCOUNTERS[fight.encounter_id]
                add_kill(db, character.id, instance, boss, fight.ended_at, report)


def refresh_kills() -> None:
    """Look for new kills of everyone. It runs every few minutes and when someone visits, after
    answering, so nobody waits for it."""
    global _next_look
    if not is_configured() or not _refreshing.acquire(blocking=False):
        return
    has_changes = False
    try:
        with SessionLocal() as db:
            fill_fights(db)  # first, because it is quick and the rest asks for each character
            if datetime.now(UTC) >= _next_look:
                _next_look = datetime.now(UTC) + LOOK_EVERY
                refresh_old(db)
                refresh_live(db)
                has_changes = update_raids(db)
                fill_owners(db)
            fill_performances(db)
            fill_histories(db)
    except Exception:
        logger.exception("Could not look for kills in Warcraft Logs")
    finally:
        _refreshing.release()
    if has_changes:  # the other dates of the week may be a second part now, or not needed
        raid_helper.refresh_all()


def fill_owners(db: Session) -> None:
    """Who recorded each log, once for each one. The newest go first."""
    known = select(LogOwner.report)
    in_raids = select(BossPull.report).where(BossPull.report.not_in(known)).distinct()
    seen = (
        select(SeenLog.report)
        .where(SeenLog.report.not_in(known))
        .order_by(SeenLog.last_at.desc())
        .limit(20)
    )
    codes = dict.fromkeys([*db.scalars(in_raids), *db.scalars(seen)])
    codes = [code for code in codes if code.isalnum()][:20]
    if codes:
        db.add_all(LogOwner(report=code, name=name) for code, name in fetch_owners(codes).items())
        db.commit()


class TooSoonError(Exception):
    """All of them have just been looked at."""


def check_now(db: Session, characters: list[Character]) -> int:
    """Look for the logs of someone who is waiting. Returns how many are new."""
    now = datetime.now(UTC)
    old = [c for c in characters if not c.logs_checked_at or c.logs_checked_at < now - WAIT]
    if not old:
        raise TooSoonError
    # If it is already looking for everyone, those are first: both would save the same logs
    if not _refreshing.acquire(timeout=20):
        raise TooSoonError
    try:
        before = set(db.scalars(select(SeenLog.report)))
        for character in old:
            character.logs_checked_at = now
            db.commit()  # before asking, so an error cannot be repeated at once either
            check_character(db, character)
            db.commit()
        update_raids(db)
        fill_owners(db)
        return len(set(db.scalars(select(SeenLog.report))) - before)
    finally:
        _refreshing.release()


def refresh_old(db: Session) -> None:
    """The new characters, and some of the others: they take turns, so a raid that has just
    started is found as soon as it is the turn of anyone in it."""
    now = datetime.now(UTC)
    last_check = Character.logs_checked_at
    active = db.scalars(
        select(Character).where(~Character.is_archived, Character.may_raid()).order_by(last_check)
    ).all()
    old = [c for c in active if c.logs_checked_at and c.logs_checked_at < now - CHECK_EVERY]
    turn = ceil(len(active) * LOOK_EVERY / CHECK_EVERY)
    for character in [c for c in active if c.logs_checked_at is None] + old[:turn]:
        if is_resting():
            return
        name = character.name
        try:
            check_character(db, character)
        except LogError as error:
            logger.warning("No kills of %s from Warcraft Logs: %s", name, error)
        character.logs_checked_at = now  # also after an error, to not insist
        db.commit()


def fill_fights(db: Session) -> None:
    """Complete the logs imported by older versions, to link each boss to its fight. The first
    ones kept no pulls at all, and the next ones not their number."""
    for raid in db.scalars(select(Raid).where(Raid.log_url.is_not(None), ~Raid.pulls.any())).all():
        code = REPORT_CODE.search(raid.log_url)
        if code and (fights := ask_fights(code[1])):
            try:
                pulls = match_log(raid, fights, []).pulls
            except LogError as error:
                logger.warning("The log of raid %s does not fit: %s", raid.id, error)
                continue
            raid.pulls = [BossPull(report=code[1], **asdict(pull)) for pull in pulls]
            db.commit()
            logger.info("Found the %s pulls of raid %s", len(pulls), raid.id)

    missing = BossPull.fight_id.is_(None)
    for report in db.scalars(select(BossPull.report).where(missing).distinct()).all():
        fights = ask_fights(report)
        pulls = db.scalars(select(BossPull).where(missing, BossPull.report == report)).all()
        for pull in pulls:
            for fight in fights:
                _, boss = ENCOUNTERS.get(fight.encounter_id, (None, None))
                if (
                    boss == pull.boss
                    and fight.started_at < pull.ended_at
                    and pull.started_at < fight.ended_at
                ):
                    pull.fight_id = fight.id
        db.commit()
        found = sum(pull.fight_id is not None for pull in pulls)
        logger.info("Found %s of %s fights in the log %s", found, len(pulls), report)


def ask_fights(report: str) -> list[LogFight]:
    """The fights of a log, or nothing if it fails or we have just asked."""
    now = datetime.now(UTC)
    if report in _asked_fights and now - _asked_fights[report] < CHECK_EVERY:
        return []
    _asked_fights[report] = now
    try:
        return fetch_fights(report_url(report))
    except LogError as error:
        logger.warning("No fights of the log %s: %s", report, error)
        return []
