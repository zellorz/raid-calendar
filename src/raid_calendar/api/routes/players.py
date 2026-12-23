from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from raid_calendar.api.deps import DbSession, IsAdmin, require_admin
from raid_calendar.models import Character, CharacterKill, Player
from raid_calendar.schemas.player import (
    CharacterRead,
    CharacterWrite,
    PlayerCreate,
    PlayerRead,
    PlayerWrite,
)
from raid_calendar.services import blizzard
from raid_calendar.services.blizzard import BlizzardError

router = APIRouter(tags=["players"])


def get_player(db: DbSession, player_id: int) -> Player:
    player = db.get(Player, player_id)
    if player is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Player not found")
    return player


def get_character(db: DbSession, character_id: int) -> Character:
    character = db.get(Character, character_id)
    if character is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Character not found")
    return character


def commit_unique_name(db: DbSession) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That name is already taken") from error


def with_class(data: CharacterWrite) -> CharacterWrite:
    """Complete a character with its class, and with its name as it is in the game."""
    if data.wow_class is not None:
        return data
    try:
        if not blizzard.is_configured():
            raise BlizzardError("Character sheets are disabled")
        name, wow_class = blizzard.fetch_identity(data.name)
    except BlizzardError as error:
        # Its own code: the web answers to it by asking for the class
        raise HTTPException(status.HTTP_424_FAILED_DEPENDENCY, str(error)) from error
    return data.model_copy(update={"name": name, "wow_class": wow_class})


@router.get("/players")
def list_players(db: DbSession) -> list[PlayerRead]:
    query = (
        select(Player).options(selectinload(Player.characters)).order_by(func.lower(Player.name))
    )
    return [PlayerRead.model_validate(player) for player in db.scalars(query)]


@router.post("/players", status_code=status.HTTP_201_CREATED)
def create_player(data: PlayerCreate, db: DbSession, admin: IsAdmin) -> PlayerRead:
    """Create a player. One per device, except for the admin, who can add anyone."""
    device_id = None if admin else data.device_id
    # Not real security (clearing the browser gives a new ID), just a brake for jokers
    if device_id and db.scalar(select(Player).where(Player.device_id == device_id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "This device already created a player")
    player = Player(name=data.name, device_id=device_id)
    db.add(player)
    commit_unique_name(db)
    return PlayerRead.model_validate(player)


@router.put("/players/{player_id}")
def rename_player(player_id: int, data: PlayerWrite, db: DbSession) -> PlayerRead:
    player = get_player(db, player_id)
    player.name = data.name
    commit_unique_name(db)
    return PlayerRead.model_validate(player)


@router.delete(
    "/players/{player_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_player(player_id: int, db: DbSession) -> None:
    """Delete a player with their characters and signups."""
    db.delete(get_player(db, player_id))
    db.commit()


@router.post("/players/{player_id}/characters", status_code=status.HTTP_201_CREATED)
def create_character(player_id: int, data: CharacterWrite, db: DbSession) -> CharacterRead:
    player = get_player(db, player_id)
    data = with_class(data)
    # Adding back an archived character recovers it, with its history
    character = db.scalar(
        select(Character).where(
            func.lower(Character.name) == data.name.lower(),
            Character.player_id == player.id,
            Character.is_archived,
        )
    )
    if character is None:
        character = Character(player_id=player.id)
        db.add(character)
    character.name, character.wow_class, character.role = data.name, data.wow_class, data.role
    character.is_archived = False
    commit_unique_name(db)
    return CharacterRead.model_validate(character)


@router.put("/characters/{character_id}")
def update_character(character_id: int, data: CharacterWrite, db: DbSession) -> CharacterRead:
    character = get_character(db, character_id)
    if data.wow_class is None and data.name == character.name:
        data.wow_class = character.wow_class
    data = with_class(data)
    if data.name != character.name:
        # What we found belongs to the old name
        db.execute(delete(CharacterKill).where(CharacterKill.character_id == character_id))
        character.logs_checked_at = None
    character.name, character.wow_class, character.role = data.name, data.wow_class, data.role
    commit_unique_name(db)
    return CharacterRead.model_validate(character)


@router.delete("/characters/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_character(character_id: int, db: DbSession) -> None:
    get_character(db, character_id).is_archived = True
    db.commit()
