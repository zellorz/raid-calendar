from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints

from raid_calendar.models.enums import Role, WowClass

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]


class CharacterWrite(BaseModel):
    name: Name
    wow_class: WowClass
    role: Role


class CharacterRead(CharacterWrite):
    model_config = ConfigDict(from_attributes=True)

    id: int
    player_id: int
    is_archived: bool


class PlayerWrite(BaseModel):
    name: Name


class PlayerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    characters: list[CharacterRead]
