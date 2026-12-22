"""Fixed game data: the raids we plan and their bosses.

It lives in code instead of the database because it only changes with a game patch.
"""

from dataclasses import dataclass
from enum import StrEnum


class Instance(StrEnum):
    BARROW_DEEPS = "barrow_deeps"
    HYJAL_SUMMIT = "hyjal_summit"


@dataclass(frozen=True)
class InstanceInfo:
    name: str
    size: int
    tanks: int
    healers: int
    bosses: tuple[str, ...]

    @property
    def dps(self) -> int:
        return self.size - self.tanks - self.healers


INSTANCES: dict[Instance, InstanceInfo] = {
    Instance.BARROW_DEEPS: InstanceInfo(
        name="Barrow Deeps",
        size=10,
        tanks=2,
        healers=2,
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
        size=20,
        tanks=2,
        healers=4,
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
}
