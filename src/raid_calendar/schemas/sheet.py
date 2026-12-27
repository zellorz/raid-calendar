from datetime import datetime

from pydantic import BaseModel, ConfigDict


class PictureRead(BaseModel):
    """What is needed to place a picture before downloading it."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    width: int
    height: int
    center: float


class ItemSet(BaseModel):
    name: str  # with the pieces worn: "Sorcerer's Regalia (2/8)"
    active_effects: list[str]


class SheetItem(BaseModel):
    slot: str
    item_id: int
    name: str
    quality: str
    kind: str
    icon: str | None = None
    level: int | None = None
    stats: list[str] = []
    bonuses: list[str]  # the stats that the game writes in green
    effects: list[str] = []
    enchants: list[str] = []
    item_set: ItemSet | None


class Talent(BaseModel):
    id: int
    name: str
    rank: int
    description: str


class TalentTree(BaseModel):
    name: str
    points: int
    talents: list[Talent]


class TalentBuild(BaseModel):
    is_active: bool
    trees: list[TalentTree]


class SheetData(BaseModel):
    """What we keep of a character. Stored as JSON: it is only a copy, never searched."""

    name: str
    level: int
    race: str
    gender: str  # MALE or FEMALE
    title: str | None = None  # with the name inside, like "Nerissa Vale the Explorer"
    guild: str | None
    ruleset: str | None  # in Forever, this is what Warcraft Logs uses instead of a realm
    item_level: float | None
    items: list[SheetItem]
    builds: list[TalentBuild]
    power_name: str
    stats: dict[str, float]


class SheetRead(BaseModel):
    character_id: int
    data: SheetData | None
    portrait: PictureRead | None
    updated_at: datetime | None
    error: str | None


class SpecRead(BaseModel):
    """One of the two builds of the dual spec, by the tree with most points."""

    name: str
    is_active: bool


class SheetSummary(BaseModel):
    character_id: int
    level: int
    race: str
    spec: str | None
    specs: list[SpecRead]
    item_level: float | None
    avatar_id: str | None  # only the head
    portrait: PictureRead | None
