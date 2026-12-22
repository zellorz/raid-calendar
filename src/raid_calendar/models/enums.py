from enum import StrEnum

from sqlalchemy import Enum


class Role(StrEnum):
    TANK = "tank"
    HEALER = "healer"
    DPS = "dps"
    FLEX = "flex"  # adapts to what each boss needs


class WowClass(StrEnum):
    DRUID = "druid"
    HUNTER = "hunter"
    MAGE = "mage"
    PALADIN = "paladin"
    PRIEST = "priest"
    ROGUE = "rogue"
    SHAMAN = "shaman"
    WARLOCK = "warlock"
    WARRIOR = "warrior"


class SignupStatus(StrEnum):
    YES = "yes"
    MAYBE = "maybe"
    NO = "no"


def enum_column(enum: type[StrEnum]) -> Enum:
    """Store the enum value as text, so adding an option later needs no ALTER TYPE."""
    return Enum(
        enum, native_enum=False, length=20, values_callable=lambda e: [item.value for item in e]
    )
