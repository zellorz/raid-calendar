from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    NaiveDatetime,
    StringConstraints,
    field_validator,
)

from raid_calendar.core.instances import Instance
from raid_calendar.models.enums import Role, SignupStatus, Spot, WowClass
from raid_calendar.schemas.player import Name
from raid_calendar.schemas.sheet import PictureRead
from raid_calendar.schemas.special_day import SpecialDayRead


def check_log_url(url: HttpUrl) -> HttpUrl:
    host = url.host or ""
    if host != "warcraftlogs.com" and not host.endswith(".warcraftlogs.com"):
        raise ValueError("The log must be a warcraftlogs.com link")
    return url


LogUrl = Annotated[HttpUrl, Field(max_length=300), AfterValidator(check_log_url)]
Notes = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]


# Local times of the group, as typed in the form
Dates = Annotated[list[NaiveDatetime], Field(min_length=1, max_length=14)]


class RaidCreate(BaseModel):
    """One raid for each date, to vote for them."""

    instance: Instance
    dates: Dates
    notes: Notes = ""
    player_id: int | None = None  # who creates it


class RaidUpdate(BaseModel):
    """All fields optional: only the ones sent are changed."""

    starts_at: NaiveDatetime | None = None
    notes: Notes | None = None
    log_url: LogUrl | None = None  # sent as null, it removes the link


class RaidContinue(BaseModel):
    """Leave a raid unfinished, with some dates of the same week to go on."""

    dates: Dates
    bosses: set[str]  # the ones killed so far
    player_id: int | None = None  # who creates it


class SignupWrite(BaseModel):
    status: SignupStatus
    spot: Spot | None = None  # by default, what they had, or what fits best
    character_id: int | None = None  # by default, the one that fits best
    role: Role | None = None  # to correct a raid that was done


class RoleWrite(BaseModel):
    role: Role


class SignupRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    player_id: int | None  # empty: a character of the guild that nobody has claimed
    character_id: int | None
    role: Role | None
    spot: Spot | None
    is_odd: bool  # none of their characters can take that place
    status: SignupStatus
    created_at: AwareDatetime


class DiscordAnswer(BaseModel):
    """Someone who only answered in Discord and we don't know who it is."""

    name: str
    status: SignupStatus
    role: Role | None
    spot: Spot | None
    wow_class: WowClass | None
    created_at: AwareDatetime


class GuestWrite(BaseModel):
    name: Name
    role: Role = Role.DPS
    spot: Spot | None = None  # better than the role, when it is known
    wow_class: WowClass | None = None


class GuestRead(GuestWrite):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: Role | None
    created_at: AwareDatetime


class KillsWrite(BaseModel):
    bosses: set[str]


class LootRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    item_id: int
    item_name: str
    awarded_to: str | None
    is_offspec: bool
    awarded_at: datetime


class LootImport(BaseModel):
    export: str = Field(max_length=5_000_000)  # text copied from Gargul


class LootImportResult(BaseModel):
    added: int
    already_there: int
    outside_raid: int  # awards from other nights in the same export


class BossLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    boss: str
    wipes: int = Field(ge=0, le=1000)
    kill_seconds: int | None = Field(default=None, ge=0, le=86_400)
    best_percent: float | None = Field(default=None, ge=0, le=100)
    deaths: int | None = None
    speed_percent: float | None = None


class PerformanceItem(BaseModel):
    """Damage per second, or healing for the healers, and the parse of that day."""

    model_config = ConfigDict(from_attributes=True)

    character_id: int
    boss: str
    role: Role
    amount: float
    percent: float | None


class PerformanceRead(PerformanceItem):
    raid_id: int | None  # empty in a raid with other people
    url: str | None = None  # and then, its log
    instance: Instance
    starts_at: datetime


class LogRead(BaseModel):
    url: LogUrl


class LogMember(BaseModel):
    """Someone in a log. With only a character, it is one of the guild that nobody has claimed.
    Without any of the two, they are a guest."""

    name: Name
    wow_class: WowClass | None = None
    role: Role | None = None  # empty when the log does not say it
    player_id: int | None = None
    character_id: int | None = None  # empty with a player: the character is not in the web yet


class LogMemberPreview(LogMember):
    name: str
    is_suggestion: bool  # it looks like that player, but someone has to confirm it
    is_guest: bool  # already in the raid as a guest


class PullItem(BaseModel):
    """One attempt at a boss."""

    model_config = ConfigDict(from_attributes=True)

    boss: str
    started_at: AwareDatetime
    ended_at: AwareDatetime
    is_kill: bool
    boss_percent: float | None = None
    fight_id: int | None = None


class LogPreview(BaseModel):
    """What a log says about a raid, to check it before saving anything."""

    pulls: list[PullItem]  # only from this log
    is_addition: bool  # the raid already has another log, and both are added up
    bosses: list[BossLogItem]  # with the other logs, if there are any
    seconds: int
    members: list[LogMemberPreview]
    absent_character_ids: list[int]
    has_roles: bool


class LogApply(BaseModel):
    """What the person decided to keep from the preview."""

    url: LogUrl
    pulls: list[PullItem] = Field(min_length=1, max_length=500)
    members: list[LogMember] = Field(max_length=100)
    remove_character_ids: set[int] = Field(default=set(), max_length=40)


class LookRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    character_id: int | None
    guest_id: int | None
    picture: PictureRead | None


class RaidRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    instance: Instance
    starts_at: AwareDatetime
    week: date
    notes: str
    created_by_id: int | None
    log_url: str | None
    log_urls: list[str]  # all the logs added up in this raid
    signups: list[SignupRead]
    guests: list[GuestRead]
    discord_answers: list[DiscordAnswer]
    discord_url: str | None  # its event
    was_skipped: bool  # nobody did it, so only the admin sees it
    was_proposed: bool  # deleting it brings the proposal back
    is_retired: bool
    is_finished: bool
    is_live: bool  # going on now, according to its log
    is_closed: bool  # only the admin can change it
    kills: list[str]
    boss_logs: list[BossLogItem]
    performances: list[PerformanceItem]
    boss_links: dict[str, str]  # boss -> its kill, or else the last try, in Warcraft Logs
    log_seconds: int | None
    deaths: int | None
    loot: list[LootRead]
    looks: list[LookRead]  # the group picture, once the raid is over
    # Only in continuations and in the raids they continue
    part: int
    continues_id: int | None
    earlier_kills: list[str]
    earlier_character_ids: list[int]

    @field_validator("kills", mode="before")
    @classmethod
    def boss_names(cls, kills: list) -> list:
        return sorted(kill if isinstance(kill, str) else kill.boss for kill in kills)


class SaveRead(BaseModel):
    character_id: int
    instance: Instance
    bosses: int
    source: Literal["raid", "log", "manual"]
    reports: list[str] = []  # codes in Warcraft Logs. A raid can be split in several


class SaveWrite(BaseModel):
    character_id: int
    instance: Instance
    week: date
    bosses: int = Field(ge=0)  # 0 removes the save


class OutingRead(BaseModel):
    """A raid that some of our characters did, with the group or with anyone."""

    model_config = ConfigDict(from_attributes=True)

    instance: Instance
    starts_at: AwareDatetime
    bosses: list[str]  # dead
    wipes: int | None  # empty without a log
    people: int
    character_ids: list[int]
    reports: list[str]
    raid_id: int | None  # when it is a raid of the group
    is_live: bool  # going on now, according to its log


class OutingAdopt(BaseModel):
    report: str = Field(max_length=40)
    instance: Instance
    starts_at: AwareDatetime


class WeekRead(BaseModel):
    week: date
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    is_current: bool
    raids: list[RaidRead]
    outings: list[OutingRead]
    saves: list[SaveRead]
    previous_saves: list[SaveRead]
    log_owners: dict[str, str]  # code of a log -> who recorded it
    special_days: list[SpecialDayRead]


class BossProgress(BaseModel):
    boss: str
    kills: int
    first_raid_id: int | None
    first_killed_at: AwareDatetime | None
    best_seconds: int | None  # only known when a log was read
    by_ourselves: bool  # not with the group, but some of us killed it with other people


class InstanceProgress(BaseModel):
    instance: Instance
    bosses: list[BossProgress]


class CharacterRaids(BaseModel):
    raids: int  # with the group
    bosses: int  # different ones it has killed, with the group or not


class BossRaid(BaseModel):
    """How a boss went in one of our raids."""

    raid_id: int
    starts_at: AwareDatetime
    is_dead: bool
    wipes: int | None  # empty when there is no log
    kill_seconds: int | None
    best_percent: float | None


class BossAward(BaseModel):
    awarded_to: str | None
    raid_id: int
    starts_at: AwareDatetime


class ItemRead(BaseModel):
    """An item, as the website shows it."""

    id: int
    name: str
    quality: int
    level: int | None
    slot: str
    kind: str  # Cloth, Sword...
    icon: str | None
    stats: list[str]
    bonuses: list[str]  # in green
    effects: list[str]


class BossItem(ItemRead):
    group: str
    awards: list[BossAward]  # who got it in our raids


class BossRead(BaseModel):
    raids: list[BossRaid]
    loot: list[BossItem]
    tier: list[str]  # slots of the tier pieces that its tokens are changed for


class InstanceRead(BaseModel):
    slug: Instance
    name: str
    short_name: str
    size: int
    bosses: list[str]


class MetaRead(BaseModel):
    timezone: str
    is_admin: bool
    invite_word: str | None
    can_read_logs: bool
    has_sheets: bool
    has_logs: bool
    has_discord: bool
    instances: list[InstanceRead]
