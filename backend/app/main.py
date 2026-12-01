import hashlib
import os
import secrets
import sqlite3
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Iterator
from uuid import uuid4

from fastapi import APIRouter, Cookie, Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from app.database import (
    DEFAULT_DATABASE_PATH,
    connect,
    create_board,
    create_user,
    hash_password,
    initialize_database,
    resolve_database_path,
    verify_password,
)
from app.openrouter import (
    OpenRouterConfigurationError,
    OpenRouterUpstreamError,
    chat_completion,
)
from app.schemas import (
    BoardResponse,
    BoardSummary,
    CardResponse,
    ChangePasswordRequest,
    ChatRequest,
    ChatResponse,
    ColumnResponse,
    CreateBoardOperation,
    CreateBoardRequest,
    CreateCardRequest,
    CreateColumnRequest,
    DeleteAccountRequest,
    DeleteBoardOperation,
    EditBoardOperation,
    LoginRequest,
    MoveBoardOperation,
    MoveCardRequest,
    MoveColumnRequest,
    RegisterRequest,
    RenameBoardOperation,
    RenameColumnRequest,
    UpdateBoardRequest,
    UpdateCardRequest,
    UpdateUserRequest,
    UserResponse,
)


SESSION_COOKIE = "pm_session"
SESSION_DAYS = 30

static_dir = Path(__file__).resolve().parent.parent / "static"
router = APIRouter()


def get_db(request: Request) -> Iterator[sqlite3.Connection]:
    connection = connect(request.app.state.database_path)
    try:
        yield connection
    finally:
        connection.close()


Db = Annotated[sqlite3.Connection, Depends(get_db)]


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def now_text() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S")


def get_current_user(
    connection: Db,
    pm_session: Annotated[str | None, Cookie()] = None,
) -> sqlite3.Row:
    if pm_session:
        user = connection.execute(
            """
            SELECT users.id, users.username, users.display_name, users.theme,
                   users.password_hash
            FROM sessions
            JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.expires_at > ?
            """,
            (hash_token(pm_session), now_text()),
        ).fetchone()
        if user is not None:
            return user
    raise HTTPException(status_code=401, detail="Sign in to continue.")


CurrentUser = Annotated[sqlite3.Row, Depends(get_current_user)]


def user_response(user: sqlite3.Row) -> UserResponse:
    return UserResponse(
        id=user["id"],
        username=user["username"],
        display_name=user["display_name"] or user["username"],
        theme=user["theme"],
    )


def start_session(connection: sqlite3.Connection, response: Response, user_id: str) -> None:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(days=SESSION_DAYS)
    with connection:
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now_text(),))
        connection.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (hash_token(token), user_id, expires_at.strftime("%Y-%m-%d %H:%M:%S")),
        )
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_DAYS * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
    )


def require_board(connection: sqlite3.Connection, user_id: str, board_id: str) -> sqlite3.Row:
    board = connection.execute(
        "SELECT id, name, description, created_at FROM boards WHERE id = ? AND user_id = ?",
        (board_id, user_id),
    ).fetchone()
    if board is None:
        raise HTTPException(status_code=404, detail="Board not found.")
    return board


def require_column(connection: sqlite3.Connection, user_id: str, column_id: str) -> sqlite3.Row:
    column = connection.execute(
        """
        SELECT columns.id, columns.board_id, columns.position
        FROM columns
        JOIN boards ON boards.id = columns.board_id
        WHERE columns.id = ? AND boards.user_id = ?
        """,
        (column_id, user_id),
    ).fetchone()
    if column is None:
        raise HTTPException(status_code=404, detail="Column not found.")
    return column


def get_card(connection: sqlite3.Connection, board_id: str, card_id: str) -> sqlite3.Row | None:
    return connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.priority, cards.due_date,
               cards.column_id, cards.position
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE cards.id = ? AND columns.board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()


def require_card(connection: sqlite3.Connection, user_id: str, card_id: str) -> sqlite3.Row:
    card = connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.priority, cards.due_date,
               cards.column_id, cards.position, columns.board_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        JOIN boards ON boards.id = columns.board_id
        WHERE cards.id = ? AND boards.user_id = ?
        """,
        (card_id, user_id),
    ).fetchone()
    if card is None:
        raise HTTPException(status_code=404, detail="Card not found.")
    return card


def card_response(row: sqlite3.Row) -> CardResponse:
    return CardResponse(
        id=row["id"],
        title=row["title"],
        details=row["details"],
        priority=row["priority"],
        due_date=row["due_date"],
    )


def build_board_response(connection: sqlite3.Connection, board: sqlite3.Row) -> BoardResponse:
    columns = connection.execute(
        "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
        (board["id"],),
    ).fetchall()
    card_ids_by_column = {column["id"]: [] for column in columns}
    cards: dict[str, CardResponse] = {}
    rows = connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.priority, cards.due_date,
               cards.column_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY columns.position, cards.position
        """,
        (board["id"],),
    ).fetchall()
    for row in rows:
        card_ids_by_column[row["column_id"]].append(row["id"])
        cards[row["id"]] = card_response(row)

    return BoardResponse(
        id=board["id"],
        name=board["name"],
        description=board["description"],
        columns=[
            ColumnResponse(
                id=column["id"],
                title=column["title"],
                card_ids=card_ids_by_column[column["id"]],
            )
            for column in columns
        ],
        cards=cards,
    )


def board_summary(connection: sqlite3.Connection, board: sqlite3.Row) -> BoardSummary:
    card_count = connection.execute(
        """
        SELECT COUNT(*) FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        """,
        (board["id"],),
    ).fetchone()[0]
    return BoardSummary(
        id=board["id"],
        name=board["name"],
        description=board["description"],
        card_count=card_count,
        created_at=board["created_at"],
    )


def get_ordered_ids(connection: sqlite3.Connection, table: str, parent: str, parent_id: str) -> list[str]:
    rows = connection.execute(
        f"SELECT id FROM {table} WHERE {parent} = ? ORDER BY position",
        (parent_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def set_order(connection: sqlite3.Connection, table: str, parent: str, parent_id: str, ids: list[str]) -> None:
    # Shift every row out of the way first so the UNIQUE position constraint
    # never sees two rows at the same position mid-update.
    connection.execute(
        f"UPDATE {table} SET position = position + ? WHERE {parent} = ?",
        (len(ids) + 1, parent_id),
    )
    for position, item_id in enumerate(ids):
        connection.execute(
            f"UPDATE {table} SET position = ? WHERE id = ? AND {parent} = ?",
            (position, item_id, parent_id),
        )


def get_column_card_ids(connection: sqlite3.Connection, column_id: str) -> list[str]:
    return get_ordered_ids(connection, "cards", "column_id", column_id)


def set_column_card_order(connection: sqlite3.Connection, column_id: str, card_ids: list[str]) -> None:
    set_order(connection, "cards", "column_id", column_id, card_ids)


def insert_card(
    connection: sqlite3.Connection,
    column_id: str,
    title: str,
    details: str,
    priority: str,
    due_date,
    position: int | None,
) -> str:
    card_ids = get_column_card_ids(connection, column_id)
    position = len(card_ids) if position is None else position
    if position > len(card_ids):
        raise HTTPException(
            status_code=422,
            detail="Card position must be within the column's current order.",
        )
    card_id = str(uuid4())
    connection.execute(
        """
        INSERT INTO cards (id, column_id, title, details, priority, due_date, position)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            card_id,
            column_id,
            title,
            details,
            priority,
            due_date.isoformat() if due_date else None,
            len(card_ids),
        ),
    )
    card_ids.insert(position, card_id)
    set_column_card_order(connection, column_id, card_ids)
    return card_id


def relocate_card(connection: sqlite3.Connection, card: sqlite3.Row, column_id: str, position: int) -> None:
    source_column_id = card["column_id"]
    source_ids = get_column_card_ids(connection, source_column_id)
    source_ids.remove(card["id"])
    target_ids = source_ids if source_column_id == column_id else get_column_card_ids(connection, column_id)
    if position > len(target_ids):
        raise HTTPException(
            status_code=422,
            detail="Card position must be within the column's current order.",
        )
    target_ids.insert(position, card["id"])
    if source_column_id != column_id:
        connection.execute(
            "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
            (column_id, len(target_ids) - 1, card["id"]),
        )
        set_column_card_order(connection, source_column_id, source_ids)
    set_column_card_order(connection, column_id, target_ids)


def remove_card(connection: sqlite3.Connection, card: sqlite3.Row) -> None:
    connection.execute("DELETE FROM cards WHERE id = ?", (card["id"],))
    set_column_card_order(connection, card["column_id"], get_column_card_ids(connection, card["column_id"]))


def validate_board_updates(connection: sqlite3.Connection, board_id: str, updates: list) -> None:
    card_ids_by_column = {
        column_id: get_column_card_ids(connection, column_id)
        for column_id in get_ordered_ids(connection, "columns", "board_id", board_id)
    }

    def column_of(card_id: str) -> str | None:
        return next(
            (column_id for column_id, ids in card_ids_by_column.items() if card_id in ids),
            None,
        )

    for index, update in enumerate(updates):
        if isinstance(update, RenameBoardOperation):
            if update.column_id not in card_ids_by_column:
                raise HTTPException(status_code=422, detail="AI referenced an unknown column.")
        elif isinstance(update, CreateBoardOperation):
            if update.column_id not in card_ids_by_column:
                raise HTTPException(status_code=422, detail="AI referenced an unknown column.")
            target = card_ids_by_column[update.column_id]
            position = len(target) if update.position is None else update.position
            if position > len(target):
                raise HTTPException(status_code=422, detail="AI card position is out of range.")
            target.insert(position, f"ai:{index}")
        elif isinstance(update, EditBoardOperation):
            if column_of(update.card_id) is None:
                raise HTTPException(status_code=422, detail="AI referenced an unknown card.")
        elif isinstance(update, DeleteBoardOperation):
            source_column_id = column_of(update.card_id)
            if source_column_id is None:
                raise HTTPException(status_code=422, detail="AI referenced an unknown card.")
            card_ids_by_column[source_column_id].remove(update.card_id)
        elif isinstance(update, MoveBoardOperation):
            source_column_id = column_of(update.card_id)
            if source_column_id is None:
                raise HTTPException(status_code=422, detail="AI referenced an unknown card.")
            if update.column_id not in card_ids_by_column:
                raise HTTPException(status_code=422, detail="AI referenced an unknown column.")
            card_ids_by_column[source_column_id].remove(update.card_id)
            target = card_ids_by_column[update.column_id]
            if update.position > len(target):
                raise HTTPException(status_code=422, detail="AI card position is out of range.")
            target.insert(update.position, update.card_id)


def apply_board_updates(connection: sqlite3.Connection, board_id: str, updates: list) -> None:
    validate_board_updates(connection, board_id, updates)

    with connection:
        for update in updates:
            if isinstance(update, RenameBoardOperation):
                connection.execute(
                    "UPDATE columns SET title = ? WHERE id = ? AND board_id = ?",
                    (update.title, update.column_id, board_id),
                )
            elif isinstance(update, CreateBoardOperation):
                insert_card(
                    connection,
                    update.column_id,
                    update.title,
                    update.details,
                    update.priority or "medium",
                    update.due_date,
                    update.position,
                )
            elif isinstance(update, EditBoardOperation):
                card = get_card(connection, board_id, update.card_id)
                connection.execute(
                    """
                    UPDATE cards SET title = ?, details = ?, priority = ?, due_date = ?
                    WHERE id = ?
                    """,
                    (
                        update.title if update.title is not None else card["title"],
                        update.details if update.details is not None else card["details"],
                        update.priority or card["priority"],
                        update.due_date.isoformat() if update.due_date else card["due_date"],
                        update.card_id,
                    ),
                )
            elif isinstance(update, DeleteBoardOperation):
                remove_card(connection, get_card(connection, board_id, update.card_id))
            elif isinstance(update, MoveBoardOperation):
                relocate_card(
                    connection,
                    get_card(connection, board_id, update.card_id),
                    update.column_id,
                    update.position,
                )


@router.get("/", response_class=FileResponse)
async def root() -> FileResponse:
    return FileResponse(static_dir / "index.html")


@router.get("/api/status")
async def status() -> dict[str, str]:
    return {"status": "ok"}


# Accounts


@router.post("/api/auth/register", response_model=UserResponse, status_code=201)
def register(request: RegisterRequest, response: Response, connection: Db) -> UserResponse:
    username = request.username.lower()
    with connection:
        existing = connection.execute(
            "SELECT 1 FROM users WHERE username = ?", (username,)
        ).fetchone()
        if existing is not None:
            raise HTTPException(status_code=409, detail="That username is already taken.")
        user_id = create_user(connection, username, request.password, request.display_name)
        create_board(connection, user_id, "My first board")
    start_session(connection, response, user_id)
    user = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return user_response(user)


@router.post("/api/auth/login", response_model=UserResponse)
def login(request: LoginRequest, response: Response, connection: Db) -> UserResponse:
    user = connection.execute(
        "SELECT * FROM users WHERE username = ?", (request.username.lower(),)
    ).fetchone()
    if user is None or not verify_password(request.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Incorrect username or password.")
    start_session(connection, response, user["id"])
    return user_response(user)


@router.post("/api/auth/logout", status_code=204, response_class=Response)
def logout(
    connection: Db,
    pm_session: Annotated[str | None, Cookie()] = None,
) -> Response:
    if pm_session:
        with connection:
            connection.execute(
                "DELETE FROM sessions WHERE token_hash = ?", (hash_token(pm_session),)
            )
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE)
    return response


@router.get("/api/auth/me", response_model=UserResponse)
def read_me(user: CurrentUser) -> UserResponse:
    return user_response(user)


@router.patch("/api/auth/me", response_model=UserResponse)
def update_me(request: UpdateUserRequest, user: CurrentUser, connection: Db) -> UserResponse:
    with connection:
        if request.display_name is not None:
            connection.execute(
                "UPDATE users SET display_name = ? WHERE id = ?",
                (request.display_name, user["id"]),
            )
        if request.theme is not None:
            connection.execute(
                "UPDATE users SET theme = ? WHERE id = ?", (request.theme, user["id"])
            )
    updated = connection.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return user_response(updated)


@router.post("/api/auth/password", status_code=204, response_class=Response)
def change_password(
    request: ChangePasswordRequest,
    user: CurrentUser,
    connection: Db,
    pm_session: Annotated[str | None, Cookie()] = None,
) -> Response:
    if not verify_password(request.current_password, user["password_hash"]):
        raise HTTPException(status_code=403, detail="Current password is incorrect.")
    with connection:
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(request.new_password), user["id"]),
        )
        # Sign out every other session for this account.
        connection.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
            (user["id"], hash_token(pm_session or "")),
        )
    return Response(status_code=204)


@router.delete("/api/auth/me", status_code=204, response_class=Response)
def delete_me(request: DeleteAccountRequest, user: CurrentUser, connection: Db) -> Response:
    if not verify_password(request.password, user["password_hash"]):
        raise HTTPException(status_code=403, detail="Password is incorrect.")
    with connection:
        connection.execute("DELETE FROM users WHERE id = ?", (user["id"],))
    response = Response(status_code=204)
    response.delete_cookie(SESSION_COOKIE)
    return response


# Boards


@router.get("/api/boards", response_model=list[BoardSummary])
def list_boards(user: CurrentUser, connection: Db) -> list[BoardSummary]:
    boards = connection.execute(
        """
        SELECT id, name, description, created_at FROM boards
        WHERE user_id = ? ORDER BY created_at, rowid
        """,
        (user["id"],),
    ).fetchall()
    return [board_summary(connection, board) for board in boards]


@router.post("/api/boards", response_model=BoardSummary, status_code=201)
def add_board(request: CreateBoardRequest, user: CurrentUser, connection: Db) -> BoardSummary:
    with connection:
        board_id = create_board(connection, user["id"], request.name, request.description)
    return board_summary(connection, require_board(connection, user["id"], board_id))


@router.get("/api/boards/{board_id}", response_model=BoardResponse)
def read_board(board_id: str, user: CurrentUser, connection: Db) -> BoardResponse:
    return build_board_response(connection, require_board(connection, user["id"], board_id))


@router.patch("/api/boards/{board_id}", response_model=BoardSummary)
def update_board(
    board_id: str, request: UpdateBoardRequest, user: CurrentUser, connection: Db
) -> BoardSummary:
    require_board(connection, user["id"], board_id)
    with connection:
        if request.name is not None:
            connection.execute("UPDATE boards SET name = ? WHERE id = ?", (request.name, board_id))
        if request.description is not None:
            connection.execute(
                "UPDATE boards SET description = ? WHERE id = ?", (request.description, board_id)
            )
    return board_summary(connection, require_board(connection, user["id"], board_id))


@router.delete("/api/boards/{board_id}", status_code=204, response_class=Response)
def delete_board(board_id: str, user: CurrentUser, connection: Db) -> Response:
    require_board(connection, user["id"], board_id)
    with connection:
        connection.execute("DELETE FROM boards WHERE id = ?", (board_id,))
    return Response(status_code=204)


@router.post("/api/boards/{board_id}/chat", response_model=ChatResponse)
async def chat(board_id: str, request: ChatRequest, user: CurrentUser, connection: Db) -> ChatResponse:
    board = require_board(connection, user["id"], board_id)
    history = [message.model_dump(by_alias=True) for message in request.history]
    try:
        ai_response = await chat_completion(
            request.prompt,
            board=build_board_response(connection, board).model_dump(by_alias=True, mode="json"),
            history=history,
        )
    except OpenRouterConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except OpenRouterUpstreamError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    if not ai_response.board_updates:
        return ChatResponse(response=ai_response.response)
    apply_board_updates(connection, board_id, ai_response.board_updates)
    return ChatResponse(
        response=ai_response.response,
        board=build_board_response(connection, board),
        board_updated=True,
    )


# Columns


@router.post("/api/boards/{board_id}/columns", response_model=ColumnResponse, status_code=201)
def add_column(
    board_id: str, request: CreateColumnRequest, user: CurrentUser, connection: Db
) -> ColumnResponse:
    require_board(connection, user["id"], board_id)
    column_id = str(uuid4())
    with connection:
        position = len(get_ordered_ids(connection, "columns", "board_id", board_id))
        connection.execute(
            "INSERT INTO columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
            (column_id, board_id, request.title, position),
        )
    return ColumnResponse(id=column_id, title=request.title, card_ids=[])


@router.put("/api/columns/{column_id}", status_code=204, response_class=Response)
def rename_column(
    column_id: str, request: RenameColumnRequest, user: CurrentUser, connection: Db
) -> Response:
    require_column(connection, user["id"], column_id)
    with connection:
        connection.execute("UPDATE columns SET title = ? WHERE id = ?", (request.title, column_id))
    return Response(status_code=204)


@router.post("/api/columns/{column_id}/move", status_code=204, response_class=Response)
def move_column(
    column_id: str, request: MoveColumnRequest, user: CurrentUser, connection: Db
) -> Response:
    column = require_column(connection, user["id"], column_id)
    with connection:
        column_ids = get_ordered_ids(connection, "columns", "board_id", column["board_id"])
        column_ids.remove(column_id)
        if request.position > len(column_ids):
            raise HTTPException(status_code=422, detail="Column position is out of range.")
        column_ids.insert(request.position, column_id)
        set_order(connection, "columns", "board_id", column["board_id"], column_ids)
    return Response(status_code=204)


@router.delete("/api/columns/{column_id}", status_code=204, response_class=Response)
def delete_column(column_id: str, user: CurrentUser, connection: Db) -> Response:
    column = require_column(connection, user["id"], column_id)
    with connection:
        column_ids = get_ordered_ids(connection, "columns", "board_id", column["board_id"])
        if len(column_ids) == 1:
            raise HTTPException(status_code=422, detail="A board needs at least one column.")
        connection.execute("DELETE FROM columns WHERE id = ?", (column_id,))
        column_ids.remove(column_id)
        set_order(connection, "columns", "board_id", column["board_id"], column_ids)
    return Response(status_code=204)


# Cards


@router.post("/api/cards", response_model=CardResponse, status_code=201)
def create_card(request: CreateCardRequest, user: CurrentUser, connection: Db) -> CardResponse:
    column = require_column(connection, user["id"], request.column_id)
    with connection:
        card_id = insert_card(
            connection,
            column["id"],
            request.title,
            request.details,
            request.priority,
            request.due_date,
            request.position,
        )
    return card_response(require_card(connection, user["id"], card_id))


@router.put("/api/cards/{card_id}", response_model=CardResponse)
def update_card(
    card_id: str, request: UpdateCardRequest, user: CurrentUser, connection: Db
) -> CardResponse:
    require_card(connection, user["id"], card_id)
    with connection:
        connection.execute(
            "UPDATE cards SET title = ?, details = ?, priority = ?, due_date = ? WHERE id = ?",
            (
                request.title,
                request.details,
                request.priority,
                request.due_date.isoformat() if request.due_date else None,
                card_id,
            ),
        )
    return card_response(require_card(connection, user["id"], card_id))


@router.delete("/api/cards/{card_id}", status_code=204, response_class=Response)
def delete_card(card_id: str, user: CurrentUser, connection: Db) -> Response:
    card = require_card(connection, user["id"], card_id)
    with connection:
        remove_card(connection, card)
    return Response(status_code=204)


@router.post("/api/cards/{card_id}/move", response_model=CardResponse)
def move_card(card_id: str, request: MoveCardRequest, user: CurrentUser, connection: Db) -> CardResponse:
    card = require_card(connection, user["id"], card_id)
    target = require_column(connection, user["id"], request.column_id)
    if target["board_id"] != card["board_id"]:
        raise HTTPException(status_code=422, detail="Cards can only move within their board.")
    with connection:
        relocate_card(connection, card, request.column_id, request.position)
    return card_response(require_card(connection, user["id"], card_id))


def create_app(database_path: str | Path | None = None) -> FastAPI:
    resolved_database_path = resolve_database_path(
        database_path or os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH)
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        initialize_database(resolved_database_path)
        yield

    application = FastAPI(title="Kanban Studio", lifespan=lifespan)
    application.state.database_path = resolved_database_path
    application.include_router(router)
    application.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
    return application


app = create_app()
