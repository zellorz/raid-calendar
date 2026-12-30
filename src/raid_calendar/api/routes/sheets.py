from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from raid_calendar.api.deps import DbSession
from raid_calendar.api.routes.players import get_character
from raid_calendar.models import CharacterSheet
from raid_calendar.schemas.sheet import SheetRead, SheetSummary
from raid_calendar.services import guild, sheets
from raid_calendar.services.blizzard import is_configured

router = APIRouter(tags=["sheets"])


def read(db: DbSession, character_id: int, force: bool) -> SheetRead:
    if not is_configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Character sheets are disabled")
    sheet = sheets.get_sheet(db, get_character(db, character_id), force)
    return SheetRead(
        character_id=character_id,
        data=sheets.read_data(sheet),
        portrait=sheet.portrait,
        updated_at=sheet.updated_at,
        error=sheet.error,
    )


@router.get("/characters/{character_id}/sheet")
def read_sheet(character_id: int, db: DbSession) -> SheetRead:
    """Gear, talents and stats of a character. The first time it takes a few seconds."""
    return read(db, character_id, force=False)


@router.post("/characters/{character_id}/sheet/refresh")
def refresh_sheet(character_id: int, db: DbSession) -> SheetRead:
    """Ask Blizzard for something newer, unless we have just done it."""
    return read(db, character_id, force=True)


@router.get("/sheets")
def list_sheets(db: DbSession, background: BackgroundTasks) -> list[SheetSummary]:
    """A short version of every sheet we have. The old ones are updated afterwards."""
    if not is_configured():
        return []
    background.add_task(guild.refresh)  # first, to have the sheets of whoever is new
    background.add_task(sheets.refresh_old_sheets)
    return [
        SheetSummary(
            character_id=sheet.character_id,
            level=data.level,
            race=data.race,
            spec=sheets.main_spec(data),
            specs=sheets.get_specs(data),
            item_level=data.item_level,
            avatar_id=sheet.avatar_id,
            portrait=sheet.portrait,
        )
        for sheet in db.scalars(select(CharacterSheet).options(joinedload(CharacterSheet.portrait)))
        if (data := sheets.read_data(sheet)) is not None
    ]
