"""Bring the characters of the guild, and say whose they are.

A character of the guild is here even if nobody has claimed it. If it leaves the guild, it goes away
only if it has no player, and never for good: the raids where it was still need it.
"""

import logging
from datetime import UTC, datetime, timedelta
from threading import Lock

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from raid_calendar.core.config import settings
from raid_calendar.core.db import SessionLocal
from raid_calendar.models import Character, Guild, Player, Raid, Role, Signup
from raid_calendar.services import blizzard
from raid_calendar.services.blizzard import BlizzardError, GuildAnswer, GuildMember
from raid_calendar.services.pictures import save_emblem
from raid_calendar.services.warcraft_logs import normalize_name

logger = logging.getLogger("uvicorn.error")

READ_EVERY = timedelta(hours=6)
RETRY_AFTER = timedelta(minutes=30)

_reading = Lock()
_failed_at = datetime.min.replace(tzinfo=UTC)


def is_configured() -> bool:
    return bool(settings.guild_name) and blizzard.is_configured()


def get_guild(db: Session) -> Guild | None:
    return db.get(Guild, blizzard.slug(settings.guild_name)) if is_configured() else None


def read_guild(db: Session) -> Guild:
    """Ask Blizzard now. If it fails, nothing changes."""
    answer = blizzard.fetch_guild(settings.guild_name or "")
    emblem_id = save_emblem(db, answer.emblem_url, answer.colors.get("emblem", "#ffffff"))
    now = datetime.now(UTC)
    guild = get_guild(db)
    if guild is None:
        guild = Guild(slug=blizzard.slug(settings.guild_name or ""), first_read_at=now)
        db.add(guild)
    guild.name, guild.founded_at, guild.colors = answer.name, answer.founded_at, answer.colors
    guild.emblem_id, guild.read_at = emblem_id or guild.emblem_id, now
    save_members(db, answer)
    db.commit()
    return guild


def save_members(db: Session, answer: GuildAnswer) -> None:
    everyone = db.scalars(select(Character)).all()
    by_id = {c.blizzard_id: c for c in everyone if c.blizzard_id is not None}
    by_name = {normalize_name(c.name): c for c in everyone}
    here = set()
    for member in answer.members:
        same_name = by_name.get(normalize_name(member.name))
        if same_name and normalize_name(same_name.name) != normalize_name(member.name):
            same_name = None  # it has just changed its name
        character = by_id.get(member.id)
        if character is None and same_name is not None and same_name.blizzard_id is None:
            character = same_name  # someone added it by hand
        if character is None:
            if same_name is not None:  # it was deleted, and someone else has taken its name
                free_name(db, same_name)
            character = add_member(db, member)
            if character is None:
                continue
        elif character.name != member.name:
            if same_name not in (None, character):
                free_name(db, same_name)
            character.name = member.name
        character.blizzard_id, character.level = member.id, member.level
        character.wow_class = member.wow_class or character.wow_class
        if not character.in_guild:
            character.in_guild = True
            if character.is_archived:  # its player took it out, so now it is of nobody
                character.is_archived, character.player_id = False, None
        here.add(character.id)
        db.flush()
    for character in everyone:
        if character.in_guild and character.id not in here:
            character.in_guild = False
            character.is_archived = character.is_archived or character.player_id is None
            logger.info("%s is no longer in the guild", character.name)


def add_member(db: Session, member: GuildMember) -> Character | None:
    if member.wow_class is None:
        logger.warning("Unknown class for %s", member.name)
        return None
    # Its real role comes later, with its talents
    character = Character(name=member.name, wow_class=member.wow_class, role=Role.DPS)
    db.add(character)
    db.flush()
    logger.info("New in the guild: %s", member.name)
    return character


def free_name(db: Session, old: Character) -> None:
    old.name = f"{old.name[:28]} ({old.id})"
    db.flush()


def refresh() -> None:
    """Read the guild when it is time. It runs after answering, so nobody waits for it."""
    global _failed_at
    if not is_configured() or not _reading.acquire(blocking=False):
        return
    try:
        now = datetime.now(UTC)
        with SessionLocal() as db:
            guild = get_guild(db)
            is_recent = guild is not None and now - guild.read_at < READ_EVERY
            if not is_recent and now - _failed_at > RETRY_AFTER:
                read_guild(db)
    except BlizzardError as error:
        _failed_at = datetime.now(UTC)
        logger.warning("Could not read the guild: %s", error)
    except Exception:
        _failed_at = datetime.now(UTC)
        logger.exception("Could not read the guild")
    finally:
        _reading.release()


# --- Whose it is


def find_free(db: Session, name: str) -> Character | None:
    """A character that nobody has claimed yet."""
    return db.scalar(
        select(Character).where(
            func.lower(Character.name) == name.lower(), Character.player_id.is_(None)
        )
    )


def give(db: Session, character: Character, player: Player | None) -> None:
    """Change its player, also in the raids where it has been. None: it is of nobody."""
    old_id, new_id = character.player_id, player.id if player else None
    if old_id == new_id:
        return
    signups = db.scalars(select(Signup).where(Signup.character_id == character.id)).all()
    for signup in signups:
        raid = db.get_one(Raid, signup.raid_id)
        if not raid.was_done:
            # An answer to a proposal is of the person, and they can no longer go with this one
            db.delete(signup)
            continue
        is_taken = new_id is not None and any(s.player_id == new_id for s in raid.signups)
        if signup.player_id == old_id and not is_taken:
            signup.player_id = new_id
    db.flush()
    character.player_id, character.is_main, character.is_archived = new_id, False, False
    if new_id is None and not character.in_guild:
        character.is_archived = True
    db.flush()
    db.expire_all()


def release_all(db: Session, player: Player) -> None:
    """The player is going away, but not their characters in the guild."""
    for character in [c for c in player.characters if c.in_guild]:
        give(db, character, None)
    in_guild = select(Character.id).where(Character.in_guild)
    # Also where they had come with it before giving it to someone else
    db.execute(
        update(Signup)
        .where(Signup.player_id == player.id, Signup.character_id.in_(in_guild))
        .values(player_id=None)
    )
    db.expire_all()
