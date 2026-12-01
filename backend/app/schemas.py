from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel


Priority = Literal["low", "medium", "high"]
Theme = Literal["light", "dark", "system"]


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        str_strip_whitespace=True,
    )


class UserResponse(ApiModel):
    id: str
    username: str
    display_name: str
    theme: Theme


class RegisterRequest(ApiModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(default="", max_length=64)


class LoginRequest(ApiModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1)


class UpdateUserRequest(ApiModel):
    display_name: str | None = Field(default=None, max_length=64)
    theme: Theme | None = None


class ChangePasswordRequest(ApiModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountRequest(ApiModel):
    password: str = Field(min_length=1)


class CardResponse(ApiModel):
    id: str
    title: str
    details: str
    priority: Priority = "medium"
    due_date: date | None = None


class ColumnResponse(ApiModel):
    id: str
    title: str
    card_ids: list[str]


class BoardSummary(ApiModel):
    id: str
    name: str
    description: str
    card_count: int
    created_at: str


class BoardResponse(ApiModel):
    id: str
    name: str
    description: str
    columns: list[ColumnResponse]
    cards: dict[str, CardResponse]


class CreateBoardRequest(ApiModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)


class UpdateBoardRequest(ApiModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)


class CreateColumnRequest(ApiModel):
    title: str = Field(min_length=1, max_length=60)


class RenameColumnRequest(ApiModel):
    title: str = Field(min_length=1, max_length=60)


class MoveColumnRequest(ApiModel):
    position: int = Field(ge=0)


class CreateCardRequest(ApiModel):
    column_id: str
    title: str = Field(min_length=1)
    details: str = ""
    priority: Priority = "medium"
    due_date: date | None = None
    position: int | None = Field(default=None, ge=0)


class UpdateCardRequest(ApiModel):
    title: str = Field(min_length=1)
    details: str
    priority: Priority = "medium"
    due_date: date | None = None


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
    priority: Priority | None = None
    due_date: date | None = None
    position: int | None = Field(default=None, ge=0)


class EditBoardOperation(ApiModel):
    operation: Literal["edit_card"]
    card_id: str
    title: str | None = Field(default=None, min_length=1)
    details: str | None = None
    priority: Priority | None = None
    due_date: date | None = None

    @model_validator(mode="after")
    def require_edit(self):
        if all(
            value is None
            for value in (self.title, self.details, self.priority, self.due_date)
        ):
            raise ValueError("Card edit requires a changed field.")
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


class DeleteBoardOperation(ApiModel):
    operation: Literal["delete_card"]
    card_id: str


BoardOperation = (
    CreateBoardOperation
    | EditBoardOperation
    | RenameBoardOperation
    | MoveBoardOperation
    | DeleteBoardOperation
)


class AIChatResponse(ApiModel):
    response: str
    board_updates: list[BoardOperation] = Field(default_factory=list)
