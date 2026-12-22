"""Read the "Detailed (JSON)" loot export of the Gargul addon.

The export is a list of awards. The fields used here come from the addon's source code
(Classes/AwardedLoot.lua): checksum, itemID, itemLink, awardedTo, timestamp and OS.
"""

import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256

DISENCHANTED = "||de||"  # what Gargul writes instead of a winner
ITEM_NAME = re.compile(r"\[(.+?)\]")  # an item link looks like |Hitem:123::|h[Item name]|h
ITEM_ID = re.compile(r"item:(\d+)")


class InvalidExportError(ValueError):
    """The pasted text is not a Gargul JSON export."""


@dataclass(frozen=True)
class Award:
    checksum: str
    item_id: int
    item_name: str
    awarded_to: str | None
    is_offspec: bool
    awarded_at: datetime


def parse_export(text: str) -> list[Award]:
    try:
        data = json.loads(text.strip().lstrip("\ufeff"))
    except (json.JSONDecodeError, RecursionError) as error:
        raise InvalidExportError("The text is not valid JSON") from error
    if not isinstance(data, list):
        raise InvalidExportError("Expected a list of awards")
    return [_parse_award(entry) for entry in data]


def _parse_award(entry: object) -> Award:
    try:
        if not isinstance(entry, dict):
            raise TypeError("not an award")
        link = str(entry["itemLink"])
        winner = str(entry["awardedTo"])
        timestamp = int(entry["timestamp"])
        id_in_link = ITEM_ID.search(link)
        item_id = int(entry.get("itemID") or (id_in_link.group(1) if id_in_link else 0))
        name = ITEM_NAME.search(link)
        # Awards from old Gargul versions have no ID, so build a stable one
        checksum = str(
            entry.get("checksum")
            or sha256(f"{timestamp}{item_id}{winner}".encode()).hexdigest()[:20]
        )
        return Award(
            checksum=checksum[:64],
            item_id=item_id,
            item_name=(name.group(1) if name else f"Item {item_id}")[:120],
            awarded_to=None if winner == DISENCHANTED else winner[:80],
            is_offspec=bool(entry.get("OS")),
            awarded_at=datetime.fromtimestamp(timestamp, UTC),
        )
    except (KeyError, TypeError, ValueError, OverflowError, OSError) as error:
        raise InvalidExportError("An award in the export is missing data") from error
