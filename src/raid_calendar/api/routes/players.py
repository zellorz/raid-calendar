from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from raid_calendar.api.deps import DbSession
from raid_calendar.models import Character, Player
from raid_calendar.schemas.player import CharacterRead, CharacterWrite, PlayerRead, PlayerWrite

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


@router.get("/players")
def list_players(db: DbSession) -> list[PlayerRead]:
    query = (
        select(Player).options(selectinload(Player.characters)).order_by(func.lower(Player.name))
    )
    return [PlayerRead.model_validate(player) for player in db.scalars(query)]


@router.post("/players", status_code=status.HTTP_201_CREATED)
def create_player(data: PlayerWrite, db: DbSession) -> PlayerRead:
    player = Player(name=data.name)
    db.add(player)
    commit_unique_name(db)
    return PlayerRead.model_validate(player)


@router.post("/players/{player_id}/characters", status_code=status.HTTP_201_CREATED)
def create_character(player_id: int, data: CharacterWrite, db: DbSession) -> CharacterRead:
    player = get_player(db, player_id)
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
    character.name, character.wow_class, character.role = data.name, data.wow_class, data.role
    commit_unique_name(db)
    return CharacterRead.model_validate(character)


@router.delete("/characters/{character_id}", status_code=status.HTTP_204_NO_CONTENT)
def archive_character(character_id: int, db: DbSession) -> None:
    get_character(db, character_id).is_archived = True
    db.commit()
