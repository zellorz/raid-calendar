"""Keep a copy of each character sheet, and ask Blizzard again when it gets old."""

import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Lock

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from raid_calendar.core.db import SessionLocal
from raid_calendar.core.instances import Instance
from raid_calendar.models import RAID_LEVEL, Character, CharacterSheet, GameItem
from raid_calendar.schemas.sheet import SheetData, SpecRead
from raid_calendar.services import blizzard
from raid_calendar.services.blizzard import NOT_COUNTED, BlizzardError
from raid_calendar.services.history import role_of
from raid_calendar.services.pictures import save_character
from raid_calendar.services.raid_photo import freeze_photos
from raid_calendar.services.saves import add_kill

logger = logging.getLogger("uvicorn.error")

OLD_AFTER = timedelta(hours=6)
RETRY_AFTER = timedelta(hours=1)  # when the last try failed
REFRESH_EVERY = timedelta(minutes=10)  # when someone is looking at it

# Blizzard's API forgot half of the items. These come from the files of the game, and the API is
# only needed for the ones added later. See scripts/update_game_data.py
ITEM_LEVELS: dict[int, int] = {
    int(item_id): level
    for item_id, level in json.loads(
        (Path(__file__).parent.parent / "data" / "item_levels.json").read_text()
    ).items()
}

_refreshing = Lock()


def read_data(sheet: CharacterSheet | None) -> SheetData | None:
    """The stored copy, or nothing if it was saved by a version of the app with other fields."""
    if sheet is None or sheet.data is None:
        return None
    try:
        return SheetData.model_validate(sheet.data)
    except ValidationError:
        return None


def can_raid(db: Session, character: Character) -> bool:
    """Raids are for level 60. Without a sheet we don't know the level, so we trust people."""
    data = read_data(db.get(CharacterSheet, character.id))
    return data is None or data.level >= RAID_LEVEL


def is_old(sheet: CharacterSheet | None, character: Character, now: datetime) -> bool:
    if sheet is None or sheet.name != character.name:
        return True
    if sheet.error is None and read_data(sheet) is None:
        return True
    return now - sheet.checked_at > (RETRY_AFTER if sheet.error else OLD_AFTER)


def get_sheet(db: Session, character: Character, force: bool = False) -> CharacterSheet:
    """Return the sheet of a character, asking Blizzard only if ours is old."""
    sheet = db.get(CharacterSheet, character.id)
    now = datetime.now(UTC)
    if force and sheet is not None and now - sheet.checked_at > REFRESH_EVERY:
        return update_sheet(db, character, sheet)
    return update_sheet(db, character, sheet) if is_old(sheet, character, now) else sheet


def update_sheet(db: Session, character: Character, sheet: CharacterSheet | None) -> CharacterSheet:
    """Ask Blizzard and store the answer. If it fails, the copy we had stays."""
    values: dict = {"name": character.name, "error": None}
    is_new_name = sheet is None or sheet.name != character.name
    try:
        answer = blizzard.fetch_character(character.name)
        add_item_details(db, answer.data)
        values |= {"data": answer.data.model_dump(), "updated_at": datetime.now(UTC)}
        character.level = answer.data.level
        if character.player_id is None and (spec := main_spec(answer.data)):
            character.role = role_of(character, spec)  # nobody has said it
        if answer.onyxia_killed_at:
            add_kill(db, character.id, Instance.ONYXIAS_LAIR, "Onyxia", answer.onyxia_killed_at)
        body, head = save_character(db, answer.portrait_url, answer.data.race, answer.data.gender)
        # If the picture fails, the ones we had stay, unless they were of someone else
        if body or is_new_name:
            values |= {"portrait_id": body, "avatar_id": head}
    except BlizzardError as error:
        values["error"] = str(error)
        if is_new_name:
            values |= dict.fromkeys(["data", "updated_at", "avatar_id", "portrait_id"])
    values["checked_at"] = datetime.now(UTC)
    # Two people can open the same sheet at once: the second one updates the first one's row
    db.execute(
        insert(CharacterSheet)
        .values(character_id=character.id, **values)
        .on_conflict_do_update(index_elements=["character_id"], set_=values)
    )
    db.commit()
    return db.get_one(CharacterSheet, character.id, populate_existing=True)


def add_item_details(db: Session, data: SheetData) -> None:
    """Fill in the icon and level of each item, and the average level."""
    ids = {item.item_id for item in data.items}
    known = db.scalars(select(GameItem).where(GameItem.id.in_(ids)))
    # If something was missing in the answer, it is worth asking again
    details = {
        item.id: (item.icon, item.level)
        for item in known
        if item.icon and (item.level or item.id in ITEM_LEVELS)
    }
    new = blizzard.fetch_items(sorted(ids - details.keys()))
    if new:
        rows = [{"id": i, "icon": icon, "level": level} for i, (icon, level) in new.items()]
        query = insert(GameItem).values(rows)
        changes = {"icon": query.excluded.icon, "level": query.excluded.level}
        db.execute(query.on_conflict_do_update(index_elements=["id"], set_=changes))
    details |= new
    for item in data.items:
        item.icon, level = details.get(item.item_id, (None, None))
        item.level = ITEM_LEVELS.get(item.item_id, level)

    levels = [item.level for item in data.items if item.slot not in NOT_COUNTED]
    if levels and None not in levels:  # an average with holes would be misleading
        data.item_level = round(sum(levels) / len(levels), 1)


def main_spec(data: SheetData) -> str | None:
    """The tree with most points in the talents being used."""
    return next((spec.name for spec in get_specs(data) if spec.is_active), None)


def get_specs(data: SheetData) -> list[SpecRead]:
    """One for each build that has some talent: with the dual spec, there are two."""
    specs = []
    for build in data.builds:
        tree = max(build.trees, key=lambda tree: tree.points, default=None)
        if tree is not None and tree.points > 0:
            specs.append(SpecRead(name=tree.name, is_active=build.is_active))
    return specs


def refresh_old_sheets() -> None:
    """Update every old sheet and freeze the pictures of the raids that are over.

    It runs after answering, so nobody waits for it.
    """
    if not _refreshing.acquire(blocking=False):
        return  # already running for someone else
    try:
        with SessionLocal() as db:
            now = datetime.now(UTC)
            for character in db.scalars(select(Character).where(~Character.is_archived)).all():
                sheet = db.get(CharacterSheet, character.id)
                if is_old(sheet, character, now):
                    update_sheet(db, character, sheet)
            freeze_photos(db)
    except Exception:
        logger.exception("Could not refresh the character sheets")
    finally:
        _refreshing.release()
