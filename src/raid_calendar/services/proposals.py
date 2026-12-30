"""From a proposal to the raid that was done, and back.

They are the same row, so its channel in Discord and its links stay valid, but what was proposed is
put away apart: a raid that was done only has what happened, and after a mistake nothing is lost.
"""

from datetime import datetime

from sqlalchemy.orm import Session

from raid_calendar.models import (
    GOING,
    Character,
    Guest,
    Player,
    Raid,
    Signup,
    SignupStatus,
)

ANSWER = ("player_id", "character_id", "role", "spec", "status")
GUEST = ("name", "role", "spec", "wow_class")


def keep_proposal(raid: Raid) -> None:
    """The raid has been done: put away what was proposed. Until a log says who came,
    they are the ones who said so."""
    if raid.was_done or raid.proposal is not None:
        return
    raid.proposal = {
        "starts_at": raid.starts_at.isoformat(),
        "notes": raid.notes,
        "signups": [
            {key: getattr(signup, key) for key in ANSWER}
            | {"created_at": signup.created_at.isoformat()}
            for signup in raid.signups
        ],
        "guests": [
            {key: getattr(guest, key) for key in GUEST}
            | {"created_at": guest.created_at.isoformat()}
            for guest in raid.guests
        ],
    }
    for signup in list(raid.signups):
        if signup.status in GOING:
            signup.status = SignupStatus.YES
        else:
            raid.signups.remove(signup)


def bring_back(db: Session, raid: Raid) -> None:
    """The raid was not that one: leave the proposal as it was."""
    saved = raid.proposal
    raid.kills, raid.boss_logs, raid.pulls = [], [], []
    raid.performances, raid.loot, raid.looks = [], [], []
    raid.signups, raid.guests = [], []
    raid.log_url = raid.log_seconds = raid.deaths = raid.performances_at = raid.proposal = None
    raid.was_logged = raid.is_live = raid.is_finished = False
    raid.starts_at = datetime.fromisoformat(saved["starts_at"])
    raid.notes = saved["notes"]
    db.flush()
    for answer in saved["signups"]:
        # Someone can have gone since then
        if not answer["player_id"] or db.get(Player, answer["player_id"]) is None:
            continue
        if answer["character_id"] and db.get(Character, answer["character_id"]) is None:
            continue
        raid.signups.append(Signup(**to_row(answer)))
    raid.guests = [Guest(**to_row(guest)) for guest in saved["guests"]]
    db.flush()


def to_row(saved: dict) -> dict:
    return saved | {"created_at": datetime.fromisoformat(saved["created_at"])}
