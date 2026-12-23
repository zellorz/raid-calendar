"""Rebuild our copy of the item levels and talent trees, after a patch of the game.

Blizzard's API doesn't have them: half of the items are missing and the talents come without
their place in the tree. The wowsims project reads them from the files of the game.

    git clone --depth 1 https://github.com/wowsims/forever.git /tmp/wowsims
    uv run python scripts/update_game_data.py /tmp/wowsims
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent
ITEM_LEVELS = ROOT / "src/raid_calendar/data/item_levels.json"
TALENTS = ROOT / "frontend/src/data/talents.json"
CLASSES = "druid hunter mage paladin priest rogue shaman warlock warrior".split()


def read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path: Path, data: object) -> None:
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8")


def main(source: Path) -> None:
    levels, icons = {}, {}
    for name in ("leftover_db.json", "db.json"):  # the second one is reviewed, so it wins
        database = read(source / "assets/database" / name)
        for item in database["items"]:
            level = item.get("scalingOptions", {}).get("0", {}).get("ilvl")
            if level:
                levels[item["id"]] = level
        icons |= {spell["id"]: spell["icon"] for spell in database["spellIcons"]}
    write(ITEM_LEVELS, dict(sorted(levels.items())))

    talents = {}
    for wow_class in CLASSES:
        trees = read(source / f"ui/sim/talents/trees/{wow_class}.json")
        talents[wow_class] = [
            {
                "name": tree["name"],
                "talents": [
                    {
                        "id": talent["definitionId"],  # the same ID as in Blizzard's API
                        "name": talent["fancyName"],
                        "row": talent["location"]["rowIdx"],
                        "column": talent["location"]["colIdx"],
                        "max": talent["maxPoints"],
                        "icon": icons.get(talent["spellId"]),
                        # The talent it depends on
                        "needs": [needs["rowIdx"], needs["colIdx"]]
                        if (needs := talent.get("prereqLocation"))
                        else None,
                    }
                    for talent in tree["talents"]
                ],
            }
            for tree in trees
        ]
    write(TALENTS, talents)
    print(f"{len(levels)} items and {len(talents)} classes")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
