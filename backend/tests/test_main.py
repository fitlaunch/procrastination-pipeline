import sqlite3
import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import app.main as main_module
import app.openrouter as openrouter_module
from app.database import connect
from app.main import create_app
from app.openrouter import OpenRouterUpstreamError, chat_completion
from app.schemas import (
    AIChatResponse,
    CreateBoardOperation,
    EditBoardOperation,
    MoveBoardOperation,
    RenameBoardOperation,
)


@pytest.fixture
def database_path(tmp_path):
    return tmp_path / "kanban.sqlite3"


@pytest.fixture
def client(database_path):
    with TestClient(create_app(database_path)) as test_client:
        yield test_client


def column_by_title(board, title):
    return next(column for column in board["columns"] if column["title"] == title)


def card_id_by_title(board, title):
    return next(card_id for card_id, card in board["cards"].items() if card["title"] == title)


def test_root_serves_hello_world(client) -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert "Hello World" in response.text


def test_status_api(client) -> None:
    response = client.get("/api/status")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_chat_requires_openrouter_api_key(client, monkeypatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    response = client.post("/api/chat", json={"prompt": "2+2"})

    assert response.status_code == 503
    assert response.json()["detail"] == "OPENROUTER_API_KEY is not configured."


def test_chat_completion_prompt_and_response(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    async def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://openrouter.ai/api/v1/chat/completions"
        assert request.headers["Authorization"] == "Bearer test-key"
        assert request.url.path == "/api/v1/chat/completions"
        payload = json.loads(request.content)
        assert payload["model"] == "openai/gpt-oss-120b"
        assert payload["messages"][-1] == {"role": "user", "content": "2+2"}
        assert "response_format" in payload
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '{"response":"4","board_updates":[]}'
                        }
                    }
                ]
            },
        )

    transport = httpx.MockTransport(handler)
    result = asyncio.run(
        chat_completion(
            "2+2",
            board={"columns": [], "cards": {}},
            history=[{"role": "user", "content": "Previous question"}],
            transport=transport,
        )
    )

    assert result.response == "4"
    assert result.board_updates == []


def test_chat_completion_handles_upstream_failure(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    transport = httpx.MockTransport(
        lambda request: httpx.Response(503, json={"error": "Unavailable"})
    )

    with pytest.raises(OpenRouterUpstreamError) as error:
        asyncio.run(chat_completion("2+2", transport=transport))

    assert "status 503" in str(error.value)


def test_chat_completion_has_a_total_timeout(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(openrouter_module, "OPENROUTER_TOTAL_TIMEOUT_SECONDS", 0.01)

    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0.05)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '{"response":"Done","board_updates":[]}'
                        }
                    }
                ]
            },
        )

    with pytest.raises(OpenRouterUpstreamError, match="0.01-second time limit"):
        asyncio.run(
            chat_completion(
                "Move a card",
                transport=httpx.MockTransport(handler),
            )
        )


def test_chat_applies_valid_board_updates(client, monkeypatch) -> None:
    board = client.get("/api/board").json()
    discovery_id = column_by_title(board, "Discovery")["id"]
    backlog_id = column_by_title(board, "Backlog")["id"]
    card_id = card_id_by_title(board, "Align roadmap themes")

    async def fake_chat_completion(prompt, *, board, history):
        assert prompt == "Update my board"
        assert board["columns"]
        assert history == [{"role": "user", "content": "Earlier request"}]
        return AIChatResponse(
            response="Updated the board.",
            board_updates=[
                RenameBoardOperation(
                    operation="rename_column",
                    column_id=discovery_id,
                    title="Research",
                ),
                CreateBoardOperation(
                    operation="create_card",
                    column_id=backlog_id,
                    title="AI created card",
                    details="Created by AI",
                    position=0,
                ),
                EditBoardOperation(
                    operation="edit_card",
                    card_id=card_id,
                    details="Updated by AI",
                ),
                MoveBoardOperation(
                    operation="move_card",
                    card_id=card_id,
                    column_id=discovery_id,
                    position=0,
                ),
            ],
        )

    monkeypatch.setattr(main_module, "chat_completion", fake_chat_completion)

    response = client.post(
        "/api/chat",
        json={
            "prompt": "Update my board",
            "history": [{"role": "user", "content": "Earlier request"}],
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["boardUpdated"] is True
    updated_board = payload["board"]
    assert column_by_title(updated_board, "Research")["id"] == discovery_id
    assert updated_board["cards"][card_id]["details"] == "Updated by AI"
    assert column_by_title(updated_board, "Research")["cardIds"][0] == card_id
    assert any(card["title"] == "AI created card" for card in updated_board["cards"].values())


def test_ai_move_inserts_before_existing_destination_cards(client, monkeypatch) -> None:
    board = client.get("/api/board").json()
    backlog = column_by_title(board, "Backlog")
    discovery = column_by_title(board, "Discovery")
    card_id = backlog["cardIds"][0]

    async def fake_chat_completion(prompt, *, board, history):
        return AIChatResponse(
            response="Moved the card to Discovery.",
            board_updates=[
                MoveBoardOperation(
                    operation="move_card",
                    card_id=card_id,
                    column_id=discovery["id"],
                    position=0,
                )
            ],
        )

    monkeypatch.setattr(main_module, "chat_completion", fake_chat_completion)

    response = client.post("/api/chat", json={"prompt": "Move the first card"})

    assert response.status_code == 200
    updated_board = response.json()["board"]
    assert column_by_title(updated_board, "Discovery")["cardIds"][0] == card_id
    assert card_id not in column_by_title(updated_board, "Backlog")["cardIds"]


def test_chat_only_response_does_not_change_board(client, monkeypatch) -> None:
    before = client.get("/api/board").json()

    async def fake_chat_completion(prompt, *, board, history):
        return AIChatResponse(response="No board changes.", board_updates=[])

    monkeypatch.setattr(main_module, "chat_completion", fake_chat_completion)

    response = client.post("/api/chat", json={"prompt": "What is the board status?"})

    assert response.status_code == 200
    assert response.json() == {
        "response": "No board changes.",
        "board": None,
        "boardUpdated": False,
    }
    assert client.get("/api/board").json() == before


def test_invalid_ai_operation_does_not_change_board(client, monkeypatch) -> None:
    before = client.get("/api/board").json()

    async def fake_chat_completion(prompt, *, board, history):
        return AIChatResponse(
            response="Attempted invalid updates.",
            board_updates=[
                RenameBoardOperation(
                    operation="rename_column",
                    column_id="missing",
                    title="Wrong",
                ),
                CreateBoardOperation(
                    operation="create_card",
                    column_id="missing",
                    title="Should not exist",
                ),
            ],
        )

    monkeypatch.setattr(main_module, "chat_completion", fake_chat_completion)

    response = client.post("/api/chat", json={"prompt": "Make invalid changes"})

    assert response.status_code == 422
    assert client.get("/api/board").json() == before


def test_database_is_created_and_seeded(database_path, client) -> None:
    response = client.get("/api/board")

    assert database_path.exists()
    assert response.status_code == 200
    board = response.json()
    assert [column["title"] for column in board["columns"]] == [
        "Backlog",
        "Discovery",
        "In Progress",
        "Review",
        "Done",
    ]
    assert len(board["cards"]) == 8
    assert len(board["columns"]) == 5

    connection = connect(database_path)
    try:
        assert connection.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO boards (id, user_id) VALUES ('orphan', 'missing-user')"
            )
    finally:
        connection.close()


def test_renames_only_board_columns(client) -> None:
    board = client.get("/api/board").json()
    column_id = column_by_title(board, "Discovery")["id"]

    response = client.put(
        f"/api/columns/{column_id}",
        json={"title": "Research"},
    )

    assert response.status_code == 204
    updated_board = client.get("/api/board").json()
    assert len(updated_board["columns"]) == 5
    assert column_by_title(updated_board, "Research")["id"] == column_id
    assert client.put("/api/columns/missing", json={"title": "Unknown"}).status_code == 404
    assert client.put(f"/api/columns/{column_id}", json={"title": "  "}).status_code == 422


def test_creates_updates_and_deletes_cards(client) -> None:
    board = client.get("/api/board").json()
    backlog_id = column_by_title(board, "Backlog")["id"]

    created = client.post(
        "/api/cards",
        json={
            "columnId": backlog_id,
            "title": "New card",
            "details": "Initial notes",
            "position": 1,
        },
    )

    assert created.status_code == 201
    card = created.json()
    assert card["title"] == "New card"
    board = client.get("/api/board").json()
    assert column_by_title(board, "Backlog")["cardIds"][1] == card["id"]

    updated = client.put(
        f"/api/cards/{card['id']}",
        json={"title": "Updated card", "details": "Updated notes"},
    )
    assert updated.status_code == 200
    assert updated.json() == {
        "id": card["id"],
        "title": "Updated card",
        "details": "Updated notes",
    }

    assert client.delete(f"/api/cards/{card['id']}").status_code == 204
    assert client.delete(f"/api/cards/{card['id']}").status_code == 404
    board = client.get("/api/board").json()
    assert "Updated card" not in [item["title"] for item in board["cards"].values()]
    assert client.post(
        "/api/cards",
        json={"columnId": backlog_id, "title": "  ", "details": ""},
    ).status_code == 422


def test_moves_and_reorders_cards(client) -> None:
    board = client.get("/api/board").json()
    backlog = column_by_title(board, "Backlog")
    discovery = column_by_title(board, "Discovery")
    card_id = card_id_by_title(board, "Align roadmap themes")

    moved = client.post(
        f"/api/cards/{card_id}/move",
        json={"columnId": discovery["id"], "position": 0},
    )

    assert moved.status_code == 200
    board = client.get("/api/board").json()
    assert column_by_title(board, "Backlog")["cardIds"] == backlog["cardIds"][1:]
    assert column_by_title(board, "Discovery")["cardIds"][0] == card_id

    reordered = client.post(
        f"/api/cards/{card_id}/move",
        json={"columnId": discovery["id"], "position": 1},
    )
    assert reordered.status_code == 200
    board = client.get("/api/board").json()
    assert column_by_title(board, "Discovery")["cardIds"][-1] == card_id

    assert client.post(
        f"/api/cards/{card_id}/move",
        json={"columnId": "missing-column", "position": 0},
    ).status_code == 404
    assert client.post(
        f"/api/cards/{card_id}/move",
        json={"columnId": discovery["id"], "position": 10},
    ).status_code == 422


def test_board_changes_survive_database_reinitialization(database_path) -> None:
    with TestClient(create_app(database_path)) as first_client:
        board = first_client.get("/api/board").json()
        backlog_id = column_by_title(board, "Backlog")["id"]
        first_client.put(
            f"/api/columns/{backlog_id}",
            json={"title": "Queued"},
        )
        first_client.post(
            "/api/cards",
            json={
                "columnId": backlog_id,
                "title": "Persistent card",
                "details": "Saved in SQLite",
            },
        )

    with TestClient(create_app(database_path)) as restarted_client:
        board = restarted_client.get("/api/board").json()
        queued = column_by_title(board, "Queued")
        assert len(queued["cardIds"]) == 3
        assert any(
            card["title"] == "Persistent card"
            for card in board["cards"].values()
        )
