from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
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
    history: list["ChatHistoryMessage"] = Field(default_factory=list)


class ChatHistoryMessage(ApiModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1)


class ChatResponse(ApiModel):
    response: str
    board: BoardResponse | None = None
    board_updated: bool = False


class CreateBoardOperation(ApiModel):
    operation: Literal["create_card"]
    column_id: str
    title: str = Field(min_length=1)
    details: str = ""
    position: int | None = Field(default=None, ge=0)


class EditBoardOperation(ApiModel):
    operation: Literal["edit_card"]
    card_id: str
    title: str | None = Field(default=None, min_length=1)
    details: str | None = None

    @model_validator(mode="after")
    def require_edit(self):
        if self.title is None and self.details is None:
            raise ValueError("Card edit requires title or details.")
        return self


class RenameBoardOperation(ApiModel):
    operation: Literal["rename_column"]
    column_id: str
    title: str = Field(min_length=1)


class MoveBoardOperation(ApiModel):
    operation: Literal["move_card"]
    card_id: str
    column_id: str
    position: int = Field(ge=0)


BoardOperation = (
    CreateBoardOperation
    | EditBoardOperation
    | RenameBoardOperation
    | MoveBoardOperation
)


class AIChatResponse(ApiModel):
    response: str
    board_updates: list[BoardOperation] = Field(default_factory=list)
