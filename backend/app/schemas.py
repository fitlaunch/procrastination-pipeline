from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        str_strip_whitespace=True,
    )


class CardResponse(ApiModel):
    id: str
    title: str
    details: str


class ColumnResponse(ApiModel):
    id: str
    title: str
    card_ids: list[str]


class BoardResponse(ApiModel):
    columns: list[ColumnResponse]
    cards: dict[str, CardResponse]


class RenameColumnRequest(ApiModel):
    title: str = Field(min_length=1)


class CreateCardRequest(ApiModel):
    column_id: str
    title: str = Field(min_length=1)
    details: str = ""
    position: int | None = Field(default=None, ge=0)


class UpdateCardRequest(ApiModel):
    title: str = Field(min_length=1)
    details: str


class MoveCardRequest(ApiModel):
    column_id: str
    position: int = Field(ge=0)


class ChatRequest(ApiModel):
    prompt: str = Field(min_length=1)


class ChatResponse(ApiModel):
    response: str
