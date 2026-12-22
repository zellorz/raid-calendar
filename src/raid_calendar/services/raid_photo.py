"""Freeze the group picture of the raids that are over."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.models import CharacterSheet, Raid, RaidLook, SignupStatus
from raid_calendar.services import blizzard
from raid_calendar.services.blizzard import BlizzardError
from raid_calendar.services.pictures import save_picture

OVER_AFTER = timedelta(hours=5)  # the same as in the front end
KEEP_TRYING = timedelta(days=14)  # someone can add the log or a sheet some days later


def freeze_photos(db: Session) -> None:
    """Save how everyone looks for each raid that is over. Whoever is already saved, stays."""
    now = datetime.now(UTC)
    raids = db.scalars(
        select(Raid)
        .where(Raid.starts_at < now - OVER_AFTER, Raid.starts_at > now - KEEP_TRYING)
        .order_by(Raid.starts_at)
    ).all()
    for raid in raids:
        freeze_characters(db, raid)
        freeze_guests(db, raid)


def freeze_characters(db: Session, raid: Raid) -> None:
    saved = {look.character_id for look in raid.looks}
    for signup in raid.signups:
        if signup.status != SignupStatus.YES or signup.character_id in saved:
            continue
        sheet = db.get(CharacterSheet, signup.character_id)
        if sheet is not None and sheet.portrait_id is not None:
            add_look(db, raid, sheet.portrait_id, character_id=signup.character_id)


def freeze_guests(db: Session, raid: Raid) -> None:
    saved = {look.guest_id for look in raid.looks}
    for guest in raid.guests:
        if guest.id in saved:
            continue
        try:
            url = blizzard.fetch_portrait(guest.name)
        except BlizzardError:
            return  # Blizzard is down: try again next time
        # Saved also without a picture, so that a name that doesn't exist is asked only once
        add_look(db, raid, save_picture(db, url), guest_id=guest.id)


def add_look(db: Session, raid: Raid, picture_id: str | None, **who: int) -> None:
    values = {"raid_id": raid.id, "picture_id": picture_id, **who}
    db.execute(insert(RaidLook).values(values).on_conflict_do_nothing())
    db.commit()  # one by one: the guests are slow, and this way nothing is lost
