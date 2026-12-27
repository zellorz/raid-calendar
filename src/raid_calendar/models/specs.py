"""What each class can do in a raid, with the words of Raid-Helper, which the group knows."""

from raid_calendar.models.enums import Role, Spot, WowClass

# Class, where it goes in a raid, and how the template of Raid-Helper calls it. The first of each
# place is the default. Two classes with the same spec: it adds a number to the second one
SPECS: list[tuple[WowClass, Spot, str]] = [
    (WowClass.WARRIOR, Spot.TANK, "Protection"),
    (WowClass.WARRIOR, Spot.MELEE, "Fury"),
    (WowClass.WARRIOR, Spot.MELEE, "Arms"),
    (WowClass.PALADIN, Spot.TANK, "Protection1"),
    (WowClass.PALADIN, Spot.HEALER, "Holy1"),
    (WowClass.PALADIN, Spot.MELEE, "Retribution"),
    (WowClass.DRUID, Spot.TANK, "Guardian"),
    (WowClass.DRUID, Spot.HEALER, "Restoration"),
    (WowClass.DRUID, Spot.MELEE, "Feral"),
    (WowClass.DRUID, Spot.RANGED, "Balance"),
    (WowClass.SHAMAN, Spot.HEALER, "Restoration1"),
    (WowClass.SHAMAN, Spot.MELEE, "Enhancement"),
    (WowClass.SHAMAN, Spot.RANGED, "Elemental"),
    (WowClass.PRIEST, Spot.HEALER, "Holy"),
    (WowClass.PRIEST, Spot.HEALER, "Discipline"),
    (WowClass.PRIEST, Spot.RANGED, "Shadow"),
    (WowClass.PRIEST, Spot.RANGED, "Smite"),
    (WowClass.ROGUE, Spot.MELEE, "Combat"),
    (WowClass.ROGUE, Spot.MELEE, "Assassination"),
    (WowClass.ROGUE, Spot.MELEE, "Subtlety"),
    (WowClass.HUNTER, Spot.RANGED, "Marksmanship"),
    (WowClass.HUNTER, Spot.RANGED, "Beastmastery"),
    (WowClass.HUNTER, Spot.MELEE, "Survival"),
    (WowClass.MAGE, Spot.RANGED, "Frost"),
    (WowClass.MAGE, Spot.RANGED, "Fire"),
    (WowClass.MAGE, Spot.RANGED, "Arcane"),
    (WowClass.WARLOCK, Spot.RANGED, "Affliction"),
    (WowClass.WARLOCK, Spot.RANGED, "Demonology"),
    (WowClass.WARLOCK, Spot.RANGED, "Destruction"),
]
BY_SPEC = {spec: (wow_class, spot) for wow_class, spot, spec in SPECS}
SPOT_ROLE = {
    Spot.TANK: Role.TANK,
    Spot.HEALER: Role.HEALER,
    Spot.MELEE: Role.DPS,
    Spot.RANGED: Role.DPS,
}


def spots_of(wow_class: WowClass) -> set[Spot]:
    return {spot for c, spot, _ in SPECS if c == wow_class}


def _has_talents(spec: str, talents: str) -> bool:
    talents = talents.lower().replace(" ", "")
    return bool(talents) and talents.startswith(spec.lower().rstrip("1"))


def spec_for(wow_class: WowClass | None, spot: Spot, talents: str = "") -> str:
    """The spec of someone who goes there. The talents choose between several."""
    options = [spec for c, s, spec in SPECS if c == wow_class and s == spot]
    if not options:  # a guest without class, or a class in a place that isn't its own
        return next(spec for _, s, spec in SPECS if s == spot)
    return next((spec for spec in options if _has_talents(spec, talents)), options[0])


def spec_of(wow_class: WowClass | None, role: Role | None, talents: str = "") -> str:
    """The same, when we only know the role. Someone flex goes with the talents of today."""
    options = [(spot, spec) for c, spot, spec in SPECS if c == wow_class]
    same_role = [option for option in options if SPOT_ROLE[option[0]] == role] or (
        options if role in (Role.FLEX, None) else []
    )
    if not same_role:
        spot = {Role.TANK: Spot.TANK, Role.HEALER: Spot.HEALER}.get(role, Spot.MELEE)
        return spec_for(None, spot)
    return next((spec for _, spec in same_role if _has_talents(spec, talents)), same_role[0][1])


def is_active(wow_class: WowClass, spot: Spot, talents: str) -> bool:
    """If those are the talents to go there."""
    return any(c == wow_class and s == spot and _has_talents(t, talents) for c, s, t in SPECS)
