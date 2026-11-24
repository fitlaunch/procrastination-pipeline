import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Iterator
from uuid import uuid4

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from app.database import (
    DEFAULT_DATABASE_PATH,
    DEMO_USERNAME,
    connect,
    initialize_database,
    resolve_database_path,
)
from app.schemas import (
    AIChatResponse,
    BoardResponse,
    CardResponse,
    ChatRequest,
    ChatResponse,
    ColumnResponse,
    CreateBoardOperation,
    CreateCardRequest,
    EditBoardOperation,
    MoveCardRequest,
    MoveBoardOperation,
    RenameBoardOperation,
    RenameColumnRequest,
    UpdateCardRequest,
)
from app.openrouter import (
    OpenRouterConfigurationError,
    OpenRouterUpstreamError,
    chat_completion,
)


static_dir = Path(__file__).resolve().parent.parent / "static"
router = APIRouter()


def get_db(request: Request) -> Iterator[sqlite3.Connection]:
    connection = connect(request.app.state.database_path)
    try:
        yield connection
    finally:
        connection.close()


def require_demo_board_id(connection: sqlite3.Connection) -> str:
    row = connection.execute(
        """
        SELECT boards.id
        FROM boards
        JOIN users ON users.id = boards.user_id
        WHERE users.username = ?
        """,
        (DEMO_USERNAME,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Board not found.")
    return row["id"]


def build_board_response(
    connection: sqlite3.Connection, board_id: str
) -> BoardResponse:
    columns = connection.execute(
        """
        SELECT id, title
        FROM columns
        WHERE board_id = ?
        ORDER BY position
        """,
        (board_id,),
    ).fetchall()
    card_ids_by_column = {column["id"]: [] for column in columns}
    cards: dict[str, CardResponse] = {}
    rows = connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.column_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY columns.position, cards.position
        """,
        (board_id,),
    ).fetchall()
    for row in rows:
        card_ids_by_column[row["column_id"]].append(row["id"])
        cards[row["id"]] = CardResponse(
            id=row["id"],
            title=row["title"],
            details=row["details"],
        )

    return BoardResponse(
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


def get_card(
    connection: sqlite3.Connection, board_id: str, card_id: str
) -> sqlite3.Row | None:
    return connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.column_id, cards.position
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE cards.id = ? AND columns.board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()


def get_column_card_ids(connection: sqlite3.Connection, column_id: str) -> list[str]:
    rows = connection.execute(
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
        (column_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def set_column_card_order(
    connection: sqlite3.Connection, column_id: str, card_ids: list[str]
) -> None:
    offset = len(card_ids) + 1
    connection.execute(
        "UPDATE cards SET position = position + ? WHERE column_id = ?",
        (offset, column_id),
    )
    for position, card_id in enumerate(card_ids):
        connection.execute(
            "UPDATE cards SET position = ? WHERE id = ? AND column_id = ?",
            (position, card_id, column_id),
        )


def validate_board_updates(
    connection: sqlite3.Connection,
    board_id: str,
    updates: list,
) -> dict[str, list[str]]:
    card_ids_by_column = {
        column["id"]: get_column_card_ids(connection, column["id"])
        for column in connection.execute(
            "SELECT id FROM columns WHERE board_id = ?",
            (board_id,),
        ).fetchall()
    }

    for update in updates:
        if isinstance(update, RenameBoardOperation):
            column = connection.execute(
                "SELECT id FROM columns WHERE id = ? AND board_id = ?",
                (update.column_id, board_id),
            ).fetchone()
            if column is None:
                raise HTTPException(status_code=422, detail="AI referenced an unknown column.")
        elif isinstance(update, CreateBoardOperation):
            if update.column_id not in card_ids_by_column:
                raise HTTPException(status_code=422, detail="AI referenced an unknown column.")
            position = len(card_ids_by_column[update.column_id]) if update.position is None else update.position
            if position > len(card_ids_by_column[update.column_id]):
                raise HTTPException(status_code=422, detail="AI card position is out of range.")
            card_ids_by_column[update.column_id].insert(position, f"ai:{len(updates)}")
        elif isinstance(update, EditBoardOperation):
            card = get_card(connection, board_id, update.card_id)
            if card is None:
                raise HTTPException(status_code=422, detail="AI referenced an unknown card.")
        elif isinstance(update, MoveBoardOperation):
            card = get_card(connection, board_id, update.card_id)
            if card is None:
                raise HTTPException(status_code=422, detail="AI referenced an unknown card.")
            if update.column_id not in card_ids_by_column:
                raise HTTPException(status_code=422, detail="AI referenced an unknown column.")
            source_column_id = card["column_id"]
            source_ids = card_ids_by_column[source_column_id]
            if update.card_id not in source_ids:
                raise HTTPException(status_code=422, detail="AI card is not in its source column.")
            if update.position > len(card_ids_by_column[update.column_id]) - (1 if source_column_id == update.column_id else 0):
                raise HTTPException(status_code=422, detail="AI card position is out of range.")
            source_ids.remove(update.card_id)
            card_ids_by_column[update.column_id].insert(update.position, update.card_id)

    return card_ids_by_column


def apply_board_updates(
    connection: sqlite3.Connection,
    board_id: str,
    updates: list,
) -> None:
    validate_board_updates(connection, board_id, updates)

    with connection:
        for update in updates:
            if isinstance(update, RenameBoardOperation):
                connection.execute(
                    "UPDATE columns SET title = ? WHERE id = ? AND board_id = ?",
                    (update.title, update.column_id, board_id),
                )
            elif isinstance(update, CreateBoardOperation):
                card_ids = get_column_card_ids(connection, update.column_id)
                position = len(card_ids) if update.position is None else update.position
                card_id = str(uuid4())
                connection.execute(
                    """
                    INSERT INTO cards (id, column_id, title, details, position)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (card_id, update.column_id, update.title, update.details, len(card_ids)),
                )
                card_ids.insert(position, card_id)
                set_column_card_order(connection, update.column_id, card_ids)
            elif isinstance(update, EditBoardOperation):
                card = get_card(connection, board_id, update.card_id)
                title = card["title"] if update.title is None else update.title
                details = card["details"] if update.details is None else update.details
                connection.execute(
                    "UPDATE cards SET title = ?, details = ? WHERE id = ?",
                    (title, details, update.card_id),
                )
            elif isinstance(update, MoveBoardOperation):
                card = get_card(connection, board_id, update.card_id)
                source_column_id = card["column_id"]
                source_ids = get_column_card_ids(connection, source_column_id)
                source_ids.remove(update.card_id)

                if source_column_id == update.column_id:
                    source_ids.insert(update.position, update.card_id)
                    set_column_card_order(connection, source_column_id, source_ids)
                else:
                    target_ids = get_column_card_ids(connection, update.column_id)
                    target_ids.insert(update.position, update.card_id)
                    set_column_card_order(
                        connection, update.column_id, target_ids
                    )
                    connection.execute(
                        "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
                        (update.column_id, update.position, update.card_id),
                    )
                    set_column_card_order(connection, source_column_id, source_ids)


@router.get("/", response_class=FileResponse)
async def root() -> FileResponse:
    return FileResponse(static_dir / "index.html")


@router.get("/api/status")
async def status() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/api/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    connection: sqlite3.Connection = Depends(get_db),
) -> ChatResponse:
    board_id = require_demo_board_id(connection)
    board = build_board_response(connection, board_id)
    history = [message.model_dump(by_alias=True) for message in request.history]
    try:
        ai_response = await chat_completion(
            request.prompt,
            board=board.model_dump(by_alias=True),
            history=history,
        )
    except OpenRouterConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except OpenRouterUpstreamError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error

    if ai_response.board_updates:
        try:
            apply_board_updates(connection, board_id, ai_response.board_updates)
        except HTTPException:
            raise
        updated_board = build_board_response(connection, board_id)
        return ChatResponse(
            response=ai_response.response,
            board=updated_board,
            board_updated=True,
        )
    return ChatResponse(response=ai_response.response)


@router.get("/api/board", response_model=BoardResponse)
def read_board(connection: sqlite3.Connection = Depends(get_db)) -> BoardResponse:
    board_id = require_demo_board_id(connection)
    return build_board_response(connection, board_id)


@router.put("/api/columns/{column_id}", status_code=204, response_class=Response)
def rename_column(
    column_id: str,
    request: RenameColumnRequest,
    connection: sqlite3.Connection = Depends(get_db),
) -> Response:
    with connection:
        board_id = require_demo_board_id(connection)
        result = connection.execute(
            "UPDATE columns SET title = ? WHERE id = ? AND board_id = ?",
            (request.title, column_id, board_id),
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Column not found.")
    return Response(status_code=204)


@router.post("/api/cards", response_model=CardResponse, status_code=201)
def create_card(
    request: CreateCardRequest,
    connection: sqlite3.Connection = Depends(get_db),
) -> CardResponse:
    with connection:
        board_id = require_demo_board_id(connection)
        column = connection.execute(
            "SELECT id FROM columns WHERE id = ? AND board_id = ?",
            (request.column_id, board_id),
        ).fetchone()
        if column is None:
            raise HTTPException(status_code=404, detail="Column not found.")

        card_ids = get_column_card_ids(connection, request.column_id)
        position = len(card_ids) if request.position is None else request.position
        if position > len(card_ids):
            raise HTTPException(
                status_code=422,
                detail="Card position must be within the column's current order.",
            )

        card_id = str(uuid4())
        connection.execute(
            """
            INSERT INTO cards (id, column_id, title, details, position)
            VALUES (?, ?, ?, ?, ?)
            """,
            (card_id, request.column_id, request.title, request.details, len(card_ids)),
        )
        card_ids.insert(position, card_id)
        set_column_card_order(connection, request.column_id, card_ids)

    return CardResponse(
        id=card_id,
        title=request.title,
        details=request.details,
    )


@router.put("/api/cards/{card_id}", response_model=CardResponse)
def update_card(
    card_id: str,
    request: UpdateCardRequest,
    connection: sqlite3.Connection = Depends(get_db),
) -> CardResponse:
    with connection:
        board_id = require_demo_board_id(connection)
        result = connection.execute(
            """
            UPDATE cards
            SET title = ?, details = ?
            WHERE id = ? AND column_id IN (
                SELECT id FROM columns WHERE board_id = ?
            )
            """,
            (request.title, request.details, card_id, board_id),
        )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="Card not found.")
        row = get_card(connection, board_id, card_id)

    return CardResponse(id=row["id"], title=row["title"], details=row["details"])


@router.delete("/api/cards/{card_id}", status_code=204, response_class=Response)
def delete_card(
    card_id: str,
    connection: sqlite3.Connection = Depends(get_db),
) -> Response:
    with connection:
        board_id = require_demo_board_id(connection)
        row = get_card(connection, board_id, card_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Card not found.")

        connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        remaining_ids = get_column_card_ids(connection, row["column_id"])
        set_column_card_order(connection, row["column_id"], remaining_ids)

    return Response(status_code=204)


@router.post("/api/cards/{card_id}/move", response_model=CardResponse)
def move_card(
    card_id: str,
    request: MoveCardRequest,
    connection: sqlite3.Connection = Depends(get_db),
) -> CardResponse:
    with connection:
        board_id = require_demo_board_id(connection)
        card = get_card(connection, board_id, card_id)
        if card is None:
            raise HTTPException(status_code=404, detail="Card not found.")

        target_column = connection.execute(
            "SELECT id FROM columns WHERE id = ? AND board_id = ?",
            (request.column_id, board_id),
        ).fetchone()
        if target_column is None:
            raise HTTPException(status_code=404, detail="Column not found.")

        source_column_id = card["column_id"]
        source_card_ids = get_column_card_ids(connection, source_column_id)
        source_card_ids.remove(card_id)
        if source_column_id == request.column_id:
            target_card_ids = source_card_ids
            if request.position > len(target_card_ids):
                raise HTTPException(
                    status_code=422,
                    detail="Card position must be within the column's current order.",
                )
            target_card_ids.insert(request.position, card_id)
            set_column_card_order(connection, source_column_id, target_card_ids)
        else:
            target_card_ids = get_column_card_ids(connection, request.column_id)
            if request.position > len(target_card_ids):
                raise HTTPException(
                    status_code=422,
                    detail="Card position must be within the column's current order.",
                )
            target_card_ids.insert(request.position, card_id)
            connection.execute(
                "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
                (request.column_id, len(target_card_ids) - 1, card_id),
            )
            set_column_card_order(connection, source_column_id, source_card_ids)
            set_column_card_order(connection, request.column_id, target_card_ids)

        updated_card = get_card(connection, board_id, card_id)

    return CardResponse(
        id=updated_card["id"],
        title=updated_card["title"],
        details=updated_card["details"],
    )


def create_app(database_path: str | Path | None = None) -> FastAPI:
    resolved_database_path = resolve_database_path(
        database_path or os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH)
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        initialize_database(resolved_database_path)
        yield

    application = FastAPI(title="Project Management MVP", lifespan=lifespan)
    application.state.database_path = resolved_database_path
    application.include_router(router)
    application.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
    return application


app = create_app()
