from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select

from raid_calendar.api.deps import DbSession, require_admin
from raid_calendar.models import Character
from raid_calendar.schemas.guild import GuildPage, GuildRead
from raid_calendar.schemas.player import CharacterRead
from raid_calendar.services import guild
from raid_calendar.services.blizzard import BlizzardError

router = APIRouter(tags=["guild"])


@router.get("/guild")
def read_guild(db: DbSession) -> GuildPage:
    found = guild.get_guild(db)
    free = (
        select(Character).where(Character.player_id.is_(None)).order_by(func.lower(Character.name))
    )
    return GuildPage(
        is_configured=guild.is_configured(),
        guild=GuildRead.model_validate(found) if found else None,
        characters=[CharacterRead.model_validate(character) for character in db.scalars(free)],
    )


@router.post("/guild/refresh", dependencies=[Depends(require_admin)])
def refresh_guild(db: DbSession) -> GuildPage:
    """Look for changes now, without waiting for the next time."""
    if not guild.is_configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "There is no guild")
    try:
        guild.read_guild(db)
    except BlizzardError as error:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(error)) from error
    return read_guild(db)
