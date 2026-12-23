import time
from collections import deque

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from raid_calendar.api.deps import same_key
from raid_calendar.core.config import settings

router = APIRouter(tags=["invite"])

# A word is much easier to guess than the key, so nobody can try many of them
MAX_FAILURES = 20
WINDOW = 60  # seconds
_failures: deque[float] = deque()


class InviteRead(BaseModel):
    key: str


@router.get("/invite/{word}")
def read_invite(word: str) -> InviteRead:
    """Exchange the word of the short invite link for the key of the group."""
    now = time.monotonic()
    while _failures and now - _failures[0] > WINDOW:
        _failures.popleft()
    if len(_failures) >= MAX_FAILURES:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts")
    if not same_key(word.lower(), settings.invite_word):
        _failures.append(now)
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That invite does not exist")
    return InviteRead(key=settings.invite_key)
