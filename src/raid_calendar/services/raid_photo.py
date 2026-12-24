"""Freeze the group picture of the raids that are over.

The guests have no sheet, so their picture is kept in the raid from the moment they are added.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.models import CharacterSheet, Raid, RaidLook, SignupStatus
from raid_calendar.services import blizzard
from raid_calendar.services.blizzard import BlizzardError
from raid_calendar.services.pictures import save_picture

OVER_AFTER = timedelta(hours=5)  # the same as in the front end
GUESTS_EVERY = timedelta(days=1)  # before the raid they can change their clothes
ASK_AGAIN = timedelta(hours=1)  # when there was no picture
KEEP_TRYING = timedelta(days=14)  # someone can add the log or a sheet some days later


def freeze_photos(db: Session) -> None:
    """Save how everyone looks for each raid that is over. Whoever is already saved, stays."""
    now = datetime.now(UTC)
    raids = db.scalars(
        select(Raid)
        .where(Raid.starts_at > now - KEEP_TRYING, ~Raid.is_retired)
        .order_by(Raid.starts_at)
    ).all()
    for raid in raids:
        if raid.starts_at < now - OVER_AFTER:
            freeze_characters(db, raid)
        freeze_guests(db, raid, now)


def freeze_characters(db: Session, raid: Raid) -> None:
    saved = {look.character_id for look in raid.looks}
    for signup in raid.signups:
        if signup.status != SignupStatus.YES or signup.character_id in saved:
            continue
        sheet = db.get(CharacterSheet, signup.character_id)
        if sheet is not None and sheet.portrait_id is not None:
            add_look(db, raid, sheet.portrait_id, character_id=signup.character_id)


def is_final(look: RaidLook, raid: Raid, now: datetime) -> bool:
    """Whether the picture of a guest is good for now."""
    age = now - look.taken_at
    if look.picture_id is None:  # a wrong name, or something failed
        return age < ASK_AGAIN
    over_at = raid.starts_at + OVER_AFTER
    return look.taken_at >= over_at or (now < over_at and age < GUESTS_EVERY)


def freeze_guests(db: Session, raid: Raid, now: datetime) -> None:
    looks = {look.guest_id: look for look in raid.looks}
    for guest in raid.guests:
        look = looks.get(guest.id)
        if look is not None and is_final(look, raid, now):
            continue
        try:
            url = blizzard.fetch_portrait(guest.name)
        except BlizzardError:
            return  # Blizzard is down: try again next time
        picture_id = save_picture(db, url)
        if look is None:
            # Saved also without a picture, to not ask all the time for a name that doesn't exist
            add_look(db, raid, picture_id, guest_id=guest.id)
        else:
            look.picture_id, look.taken_at = picture_id or look.picture_id, now
            db.commit()


def add_look(db: Session, raid: Raid, picture_id: str | None, **who: int) -> None:
    values = {"raid_id": raid.id, "picture_id": picture_id, **who}
    db.execute(insert(RaidLook).values(values).on_conflict_do_nothing())
    db.commit()  # one by one: the guests are slow, and this way nothing is lost
