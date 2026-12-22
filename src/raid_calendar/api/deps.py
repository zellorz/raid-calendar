import secrets
from typing import Annotated

from fastapi import Depends, HTTPException, Security, status
from fastapi.security import APIKeyHeader
from sqlalchemy.orm import Session

from raid_calendar.core.config import settings
from raid_calendar.core.db import get_db

DbSession = Annotated[Session, Depends(get_db)]

invite_header = APIKeyHeader(name="X-Invite-Key", auto_error=False)


def require_invite(key: Annotated[str | None, Security(invite_header)]) -> None:
    """Only let in people who opened the invite link."""
    # compare_digest takes the same time whether the first or the last character is wrong
    if key is None or not secrets.compare_digest(key.encode(), settings.invite_key.encode()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Open the invite link of the group")
