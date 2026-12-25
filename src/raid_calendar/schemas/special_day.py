from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


class SpecialDayWrite(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    message: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    color: str = Field(pattern=r"^#[0-9a-f]{6}$")
    keep_picture: bool = True


class SpecialDayRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    day: date
    title: str
    message: str
    color: str
    picture_id: str | None
