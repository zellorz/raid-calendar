import secrets
from typing import Annotated

from fastapi import Depends, HTTPException, Security, status
from fastapi.security import APIKeyHeader
from sqlalchemy.orm import Session

from raid_calendar.core.config import settings
from raid_calendar.core.db import get_db

DbSession = Annotated[Session, Depends(get_db)]

invite_header = APIKeyHeader(name="X-Invite-Key", auto_error=False)
admin_header = APIKeyHeader(name="X-Admin-Key", auto_error=False)


def same_key(key: str | None, expected: str | None) -> bool:
    # compare_digest takes the same time whether the first or the last character is wrong
    return bool(key and expected) and secrets.compare_digest(key.encode(), expected.encode())


def require_invite(key: Annotated[str | None, Security(invite_header)]) -> None:
    """Only let in people who opened the invite link."""
    if not same_key(key, settings.invite_key):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Open the invite link of the group")


def is_admin(key: Annotated[str | None, Security(admin_header)]) -> bool:
    return same_key(key, settings.admin_key)


IsAdmin = Annotated[bool, Depends(is_admin)]


def require_admin(admin: IsAdmin) -> None:
    if not admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the admin can do this")
