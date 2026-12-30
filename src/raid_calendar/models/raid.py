from datetime import UTC, date, datetime, timedelta

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    or_,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, object_session, relationship

from raid_calendar.core.db import Base
from raid_calendar.core.instances import Instance
from raid_calendar.core.weeks import is_past_week, night_end
from raid_calendar.models.enums import Role, SignupStatus, Spot, WowClass, enum_column
from raid_calendar.models.player import Character, Player
from raid_calendar.models.sheet import Picture
from raid_calendar.models.specs import BY_SPEC, spec_of, spots_of

# After this long, the channel of a raid is deleted
GONE_AFTER = timedelta(days=2)
FORGOTTEN_AFTER = timedelta(days=1)  # a proposal that nobody did stops showing

MANY = 5  # people of the group in a raid that nobody proposed, to speak for all of them


class Raid(Base):
    """One planned run of an instance at a given time."""

    __tablename__ = "raids"

    id: Mapped[int] = mapped_column(primary_key=True)
    instance: Mapped[Instance] = mapped_column(enum_column(Instance))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    notes: Mapped[str] = mapped_column(String(1000), default="")
    log_url: Mapped[str | None] = mapped_column(String(300))
    # It stays even if the log is removed: once there was a log, the raid is history
    was_logged: Mapped[bool] = mapped_column(default=False, server_default=false())
    # It was not proposed: we found it in the logs, and it can be only some of us
    was_found: Mapped[bool] = mapped_column(default=False, server_default=false())
    # What was proposed and who answered, as it was when the raid was done. What happened is above
    proposal: Mapped[dict | None] = mapped_column(JSONB)
    # The log is still growing, so nothing is decided yet about the other dates
    is_live: Mapped[bool] = mapped_column(default=False, server_default=false())
    log_seconds: Mapped[int | None]  # from the first pull to the end of the last one
    deaths: Mapped[int | None]  # of people, in all the bosses and with the wipes
    # Empty in the raids from before we wrote it down
    created_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("players.id", ondelete="SET NULL"), index=True
    )
    # Its channel in Discord and the event inside. Empty: not created yet, or already deleted
    discord_channel_id: Mapped[str | None] = mapped_column(String(22))
    discord_event_id: Mapped[str | None] = mapped_column(String(22))
    discord_details: Mapped[str | None] = mapped_column(Text)  # what the event says now
    # A raid left unfinished can go on another day, and there can be several dates to choose from
    continues_id: Mapped[int | None] = mapped_column(
        ForeignKey("raids.id", ondelete="SET NULL"), index=True
    )
    # A date that is not needed any more, because the raid was finished on another one
    is_retired: Mapped[bool] = mapped_column(default=False, server_default=false())
    # The admin says that the group will not go on this week, although there are bosses alive
    is_finished: Mapped[bool] = mapped_column(default=False, server_default=false())

    # A table related to itself: remote_side marks which end is the earlier raid
    continues: Mapped["Raid | None"] = relationship(
        remote_side=[id], back_populates="continuations"
    )
    continuations: Mapped[list["Raid"]] = relationship(back_populates="continues")

    signups: Mapped[list["Signup"]] = relationship(
        order_by="Signup.id", cascade="all, delete-orphan"
    )
    guests: Mapped[list["Guest"]] = relationship(order_by="Guest.id", cascade="all, delete-orphan")
    kills: Mapped[list["BossKill"]] = relationship(cascade="all, delete-orphan")
    boss_logs: Mapped[list["BossLog"]] = relationship(cascade="all, delete-orphan")
    pulls: Mapped[list["BossPull"]] = relationship(
        order_by="BossPull.started_at", cascade="all, delete-orphan"
    )
    performances: Mapped[list["Performance"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )
    performances_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    loot: Mapped[list["LootAward"]] = relationship(
        order_by="LootAward.awarded_at", cascade="all, delete-orphan"
    )

    looks: Mapped[list["RaidLook"]] = relationship(cascade="all, delete-orphan")
    discord_signups: Mapped[list["DiscordSignup"]] = relationship(
        order_by="DiscordSignup.id", cascade="all, delete-orphan"
    )

    @property
    def is_closed(self) -> bool:
        """Only the admin can change it."""
        return self.was_logged or is_past_week(self.starts_at)

    @property
    def was_done(self) -> bool:
        return bool(self.was_logged or self.kills or self.loot)

    @property
    def is_of_group(self) -> bool:
        """If the other dates of the week depend on it. Some of us can go with other people, and
        that decides nothing for the rest."""
        came = sum(signup.status == SignupStatus.YES for signup in self.signups)
        return self.was_done and (not self.was_found or came >= MANY)

    @property
    def was_skipped(self) -> bool:
        """An option that did not win: not needed, or its day has passed, with no trace of it.

        If the group did another raid that night, it is clear as soon as the night ends. If not,
        maybe this one was done and nobody has added the log yet, so it waits a bit more."""
        if self.was_done:
            return False
        now = datetime.now(UTC)
        if self.is_retired or self.starts_at < now - FORGOTTEN_AFTER:
            return True
        end = night_end(self.starts_at)
        return end <= now and did_another(self, end)

    def earlier_parts(self) -> list["Raid"]:
        """The raids this one continues, starting with the closest."""
        parts, raid = [], self.continues
        while raid is not None:
            parts.append(raid)
            raid = raid.continues
        return parts


def did_another(raid: Raid, end: datetime) -> bool:
    """If there is some other raid done in the night that ends then."""
    db = object_session(raid)
    query = select(Raid).where(
        Raid.id != raid.id,
        Raid.starts_at >= end - timedelta(days=1),
        Raid.starts_at < end,
        or_(Raid.was_logged, Raid.kills.any(), Raid.loot.any()),
    )
    return db is not None and any(other.is_of_group for other in db.scalars(query))


class Signup(Base):
    """The answer of one player to one raid, with the character they would bring. Once it is done,
    also the characters of the guild that came and have no player."""

    __tablename__ = "signups"
    __table_args__ = (
        UniqueConstraint("raid_id", "player_id"),
        Index(
            "uq_signups_without_player",
            "raid_id",
            "character_id",
            unique=True,
            postgresql_where=text("player_id IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    raid_id: Mapped[int] = mapped_column(ForeignKey("raids.id", ondelete="CASCADE"))
    player_id: Mapped[int | None] = mapped_column(
        ForeignKey("players.id", ondelete="CASCADE"), index=True
    )
    # Empty only when the answer is "no"
    character_id: Mapped[int | None] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[Role | None] = mapped_column(enum_column(Role))
    spec: Mapped[str | None] = mapped_column(String(20))  # see specs.py
    status: Mapped[SignupStatus] = mapped_column(enum_column(SignupStatus))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # To know which answer is newer, this one or the one in Discord
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    player: Mapped[Player | None] = relationship()
    character: Mapped[Character | None] = relationship()

    @property
    def person(self) -> int:
        """The same as in Character."""
        return self.player_id or -(self.character_id or 0)

    @property
    def spot(self) -> Spot | None:
        if self.character is None:
            return None
        return BY_SPEC[self.spec or spec_of(self.character.wow_class, self.role)][1]

    @property
    def is_odd(self) -> bool:
        """In Discord anyone can choose a place that none of their characters can take."""
        return self.character is not None and self.spot not in spots_of(self.character.wow_class)


class DiscordSignup(Base):
    """A sign-up of the event in Discord, as it was the last time we looked."""

    __tablename__ = "discord_signups"
    __table_args__ = (UniqueConstraint("raid_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    raid_id: Mapped[int] = mapped_column(ForeignKey("raids.id", ondelete="CASCADE"))
    signup_id: Mapped[str] = mapped_column(String(22))  # the ID that Raid-Helper gives it
    user_id: Mapped[str | None] = mapped_column(String(22))  # empty: we added it, only by name
    name: Mapped[str] = mapped_column(String(80))
    class_name: Mapped[str] = mapped_column(String(40))  # Tank, Melee, Tentative...
    spec_name: Mapped[str | None] = mapped_column(String(40))
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    entered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Whose answer it is here, when it is also here
    player_id: Mapped[int | None] = mapped_column(ForeignKey("players.id", ondelete="SET NULL"))
    guest_id: Mapped[int | None] = mapped_column(ForeignKey("guests.id", ondelete="SET NULL"))


class Guest(Base):
    """Someone from outside the group filling a spot."""

    __tablename__ = "guests"

    id: Mapped[int] = mapped_column(primary_key=True)
    raid_id: Mapped[int] = mapped_column(ForeignKey("raids.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(40))
    role: Mapped[Role | None] = mapped_column(enum_column(Role))  # empty when not known
    wow_class: Mapped[WowClass | None] = mapped_column(enum_column(WowClass))
    spec: Mapped[str | None] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    @property
    def spot(self) -> Spot:
        return BY_SPEC[self.spec or spec_of(self.wow_class, self.role)][1]


class BossKill(Base):
    """A boss killed in a raid. The composite primary key prevents duplicates."""

    __tablename__ = "boss_kills"

    raid_id: Mapped[int] = mapped_column(
        ForeignKey("raids.id", ondelete="CASCADE"), primary_key=True
    )
    boss: Mapped[str] = mapped_column(String(60), primary_key=True)


class BossLog(Base):
    """How a boss went in a raid, according to its Warcraft Logs report."""

    __tablename__ = "boss_logs"

    raid_id: Mapped[int] = mapped_column(
        ForeignKey("raids.id", ondelete="CASCADE"), primary_key=True
    )
    boss: Mapped[str] = mapped_column(String(60), primary_key=True)
    wipes: Mapped[int]
    kill_seconds: Mapped[int | None]  # empty when the boss did not die
    best_percent: Mapped[float | None]  # health left in the best attempt, when it did not die
    deaths: Mapped[int | None]  # of people, in the kill and in the wipes
    speed_percent: Mapped[float | None]  # how many groups of the world were slower


class Performance(Base):
    """What a character did in a kill, from a log: damage per second, or healing for the healers."""

    __tablename__ = "performances"

    raid_id: Mapped[int] = mapped_column(
        ForeignKey("raids.id", ondelete="CASCADE"), primary_key=True
    )
    boss: Mapped[str] = mapped_column(String(60), primary_key=True)
    character_id: Mapped[int] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[Role] = mapped_column(enum_column(Role))
    amount: Mapped[float]
    percent: Mapped[float | None]  # the parse in Warcraft Logs, from 0 to 100


class BossPull(Base):
    """One attempt at a boss, from a log. A raid can have several logs, one per person recording,
    and with every pull we can add them up without counting the shared ones twice."""

    __tablename__ = "boss_pulls"

    id: Mapped[int] = mapped_column(primary_key=True)
    raid_id: Mapped[int] = mapped_column(ForeignKey("raids.id", ondelete="CASCADE"), index=True)
    report: Mapped[str] = mapped_column(String(40))  # code of the log in Warcraft Logs
    # Its number inside the log. Empty in the oldest ones until fill_fights() finds it
    fight_id: Mapped[int | None]
    boss: Mapped[str] = mapped_column(String(60))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    is_kill: Mapped[bool]
    boss_percent: Mapped[float | None]


class LootAward(Base):
    """An item given to someone, imported from the Gargul addon."""

    __tablename__ = "loot_awards"
    # Gargul gives every award an ID: importing the same export twice adds nothing
    __table_args__ = (UniqueConstraint("raid_id", "checksum"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    raid_id: Mapped[int] = mapped_column(ForeignKey("raids.id", ondelete="CASCADE"))
    checksum: Mapped[str] = mapped_column(String(64))
    item_id: Mapped[int]
    item_name: Mapped[str] = mapped_column(String(120))
    awarded_to: Mapped[str | None] = mapped_column(String(80))  # empty when disenchanted
    is_offspec: Mapped[bool] = mapped_column(default=False)
    awarded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RaidLook(Base):
    """How someone looked in a raid. It is the group picture, one person per row."""

    __tablename__ = "raid_looks"
    __table_args__ = (
        UniqueConstraint("raid_id", "character_id"),
        UniqueConstraint("raid_id", "guest_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    raid_id: Mapped[int] = mapped_column(ForeignKey("raids.id", ondelete="CASCADE"))
    # One of the two
    character_id: Mapped[int | None] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), index=True
    )
    guest_id: Mapped[int | None] = mapped_column(
        ForeignKey("guests.id", ondelete="CASCADE"), index=True
    )
    picture_id: Mapped[str | None] = mapped_column(ForeignKey("pictures.id"))
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    picture: Mapped[Picture | None] = relationship()


class ManualSave(Base):
    """A save from a raid done outside the group, marked by hand."""

    __tablename__ = "manual_saves"

    character_id: Mapped[int] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    instance: Mapped[Instance] = mapped_column(enum_column(Instance), primary_key=True)
    week: Mapped[date] = mapped_column(primary_key=True)
    bosses: Mapped[int]


class CharacterKill(Base):
    """A boss that a character killed in some week, with us or with anyone else. It comes from
    public logs and from Blizzard, and completes the saves of our own raids."""

    __tablename__ = "character_kills"

    character_id: Mapped[int] = mapped_column(
        ForeignKey("characters.id", ondelete="CASCADE"), primary_key=True
    )
    week: Mapped[date] = mapped_column(primary_key=True)
    instance: Mapped[Instance] = mapped_column(enum_column(Instance), primary_key=True)
    boss: Mapped[str] = mapped_column(String(60), primary_key=True)
    report: Mapped[str | None] = mapped_column(String(40))  # empty when Blizzard said it
