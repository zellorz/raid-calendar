"""Fixed game data: the raids we plan and their bosses.

It lives in code instead of the database because it only changes with a game patch.
"""

from dataclasses import dataclass
from enum import StrEnum


class Instance(StrEnum):
    BARROW_DEEPS = "barrow_deeps"
    HYJAL_SUMMIT = "hyjal_summit"
    ONYXIAS_LAIR = "onyxias_lair"


@dataclass(frozen=True)
class InstanceInfo:
    name: str
    short_name: str
    size: int
    bosses: tuple[str, ...]


INSTANCES: dict[Instance, InstanceInfo] = {
    Instance.BARROW_DEEPS: InstanceInfo(
        name="Barrow Deeps",
        short_name="Barrow",
        size=10,
        bosses=(
            "Chillhowl",
            "Khalith the Dreadspinner",
            "Amethrax",
            "Ravus and Darlissa",
            "Elder Tangleclaw",
            "Well of Sorrow",
            "Del'lynar Songwood",
            "Sonya Darkhallow",
            "Umbrinoth",
        ),
    ),
    Instance.HYJAL_SUMMIT: InstanceInfo(
        name="Hyjal Summit",
        short_name="Hyjal",
        size=20,
        bosses=(
            "Bandalar",
            "Ancient of Decay",
            "Time-Lost Battalion",
            "Sylvestris Dusksong",
            "Old Gloomlurker",
            "Gharalis the Abyssal",
            "Kathris the Haunted",
            "Anara Chillwind",
            "Elder Minderel",
            "Tracker Stillwind",
            "Council of Thorns",
            "Nythus the Dreambound",
            "The Wild King",
        ),
    ),
    Instance.ONYXIAS_LAIR: InstanceInfo(
        name="Onyxia's Lair",
        short_name="Onyxia",
        size=40,
        bosses=("Onyxia",),
    ),
}
