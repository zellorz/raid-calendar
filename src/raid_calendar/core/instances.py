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
    encounters: dict[int, str]  # Warcraft Logs encounter ID -> boss, in the order shown

    @property
    def bosses(self) -> tuple[str, ...]:
        return tuple(dict.fromkeys(self.encounters.values()))


INSTANCES: dict[Instance, InstanceInfo] = {
    Instance.BARROW_DEEPS: InstanceInfo(
        name="Barrow Deeps",
        short_name="Barrow",
        size=10,
        encounters={
            3491: "Chillhowl",
            3489: "Khalith the Dreadspinner",
            3484: "Amethrax",
            3485: "Ravus and Darlissa",
            3486: "Elder Tangleclaw",
            3483: "Well of Sorrow",
            3487: "Del'lynar Songwood",
            3490: "Sonya Darkhallow",
            3488: "Umbrinoth",
        },
    ),
    Instance.HYJAL_SUMMIT: InstanceInfo(
        name="Hyjal Summit",
        short_name="Hyjal",
        size=20,
        encounters={
            3337: "Bandalar",
            3344: "Ancient of Decay",
            3339: "Time-Lost Battalion",
            3340: "Sylvestris Dusksong",
            3338: "Old Gloomlurker",
            3345: "Gharalis the Abyssal",
            3346: "Kathris the Haunted",
            3341: "Anara Chillwind",
            3342: "Elder Minderel",
            3343: "Tracker Stillwind",
            3347: "Council of Thorns",
            3348: "Nythus the Dreambound",
            3349: "The Wild King",
        },
    ),
    Instance.ONYXIAS_LAIR: InstanceInfo(
        name="Onyxia's Lair",
        short_name="Onyxia",
        size=40,
        # Warcraft Logs has two sets of zones for Forever, with a different ID in each
        encounters={251084: "Onyxia", 301084: "Onyxia"},
    ),
}

# Number of a boss in Warcraft Logs -> which one it is
ENCOUNTERS: dict[int, tuple[Instance, str]] = {
    encounter_id: (instance, boss)
    for instance, info in INSTANCES.items()
    for encounter_id, boss in info.encounters.items()
}
