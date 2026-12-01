import asyncio
import json
from datetime import date

import httpx
import pytest

import app.main as main_module
import app.openrouter as openrouter_module
from app.openrouter import OpenRouterUpstreamError, chat_completion
from app.schemas import (
    AIChatResponse,
    CreateBoardOperation,
    DeleteBoardOperation,
    EditBoardOperation,
    MoveBoardOperation,
    RenameBoardOperation,
)
from conftest import card_id_by_title, column_by_title


def openrouter_reply(content: str) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def fake_ai(monkeypatch, updates, response="Done.", expected_prompt=None):
    calls = []

    async def fake_chat_completion(prompt, *, board, history):
        if expected_prompt is not None:
            assert prompt == expected_prompt
        calls.append({"prompt": prompt, "board": board, "history": history})
        return AIChatResponse(response=response, board_updates=updates)

    monkeypatch.setattr(main_module, "chat_completion", fake_chat_completion)
    return calls


def test_chat_requires_openrouter_api_key(client, board_id, monkeypatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    response = client.post(f"/api/boards/{board_id}/chat", json={"prompt": "2+2"})

    assert response.status_code == 503
    assert response.json()["detail"] == "OPENROUTER_API_KEY is not configured."


def test_chat_requires_a_session(anon_client) -> None:
    assert anon_client.post("/api/boards/any/chat", json={"prompt": "hi"}).status_code == 401


def test_chat_completion_prompt_and_response(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    async def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "https://openrouter.ai/api/v1/chat/completions"
        assert request.headers["Authorization"] == "Bearer test-key"
        payload = json.loads(request.content)
        assert payload["model"] == "openai/gpt-oss-120b"
        assert payload["messages"][0]["role"] == "system"
        assert date.today().isoformat() in payload["messages"][0]["content"]
        assert '"columns": []' in payload["messages"][0]["content"]
        assert payload["messages"][1] == {"role": "user", "content": "Previous question"}
        assert payload["messages"][-1] == {"role": "user", "content": "2+2"}
        operations = payload["response_format"]["json_schema"]["schema"]["properties"][
            "board_updates"
        ]["items"]["oneOf"]
        assert [item["properties"]["operation"]["const"] for item in operations] == [
            "create_card",
            "edit_card",
            "delete_card",
            "rename_column",
            "move_card",
        ]
        for operation in operations:
            assert set(operation["required"]) == set(operation["properties"])
        return openrouter_reply('{"response":"4","board_updates":[]}')

    result = asyncio.run(
        chat_completion(
            "2+2",
            board={"columns": [], "cards": {}},
            history=[{"role": "user", "content": "Previous question"}],
            transport=httpx.MockTransport(handler),
        )
    )

    assert result.response == "4"
    assert result.board_updates == []


def test_chat_completion_parses_new_card_fields(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    content = json.dumps(
        {
            "response": "Done",
            "board_updates": [
                {
                    "operation": "edit_card",
                    "card_id": "c1",
                    "title": None,
                    "details": None,
                    "priority": "high",
                    "due_date": "2026-12-31",
                },
                {"operation": "delete_card", "card_id": "c2"},
            ],
        }
    )

    result = asyncio.run(
        chat_completion("x", transport=httpx.MockTransport(lambda request: openrouter_reply(content)))
    )

    edit, delete = result.board_updates
    assert isinstance(edit, EditBoardOperation)
    assert edit.priority == "high"
    assert edit.due_date == date(2026, 12, 31)
    assert isinstance(delete, DeleteBoardOperation)


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (httpx.Response(503, json={"error": "Unavailable"}), "status 503"),
        (httpx.Response(200, json={"choices": []}), "invalid response"),
        (openrouter_reply("  "), "empty response"),
        (openrouter_reply("not json"), "invalid structured response"),
    ],
)
def test_chat_completion_handles_upstream_failures(monkeypatch, response, message) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    with pytest.raises(OpenRouterUpstreamError, match=message):
        asyncio.run(chat_completion("2+2", transport=httpx.MockTransport(lambda request: response)))


def test_chat_completion_has_a_total_timeout(monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(openrouter_module, "OPENROUTER_TOTAL_TIMEOUT_SECONDS", 0.01)

    async def handler(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0.05)
        return openrouter_reply('{"response":"Done","board_updates":[]}')

    with pytest.raises(OpenRouterUpstreamError, match="0.01-second time limit"):
        asyncio.run(chat_completion("Move a card", transport=httpx.MockTransport(handler)))


def test_chat_upstream_error_returns_502(client, board_id, monkeypatch) -> None:
    async def failing_chat_completion(prompt, *, board, history):
        raise OpenRouterUpstreamError("OpenRouter returned status 500.")

    monkeypatch.setattr(main_module, "chat_completion", failing_chat_completion)

    response = client.post(f"/api/boards/{board_id}/chat", json={"prompt": "hi"})

    assert response.status_code == 502
    assert response.json()["detail"] == "OpenRouter returned status 500."


def test_chat_applies_valid_board_updates(client, board, monkeypatch) -> None:
    discovery_id = column_by_title(board, "Discovery")["id"]
    backlog_id = column_by_title(board, "Backlog")["id"]
    card_id = card_id_by_title(board, "Align roadmap themes")
    removed_id = card_id_by_title(board, "Ship marketing page")
    calls = fake_ai(
        monkeypatch,
        [
            RenameBoardOperation(operation="rename_column", column_id=discovery_id, title="Research"),
            CreateBoardOperation(
                operation="create_card",
                column_id=backlog_id,
                title="AI created card",
                details="Created by AI",
                priority="high",
                due_date=date(2026, 12, 15),
                position=0,
            ),
            EditBoardOperation(operation="edit_card", card_id=card_id, details="Updated by AI", priority="low"),
            MoveBoardOperation(operation="move_card", card_id=card_id, column_id=discovery_id, position=0),
            DeleteBoardOperation(operation="delete_card", card_id=removed_id),
        ],
        response="Updated the board.",
        expected_prompt="Update my board",
    )

    response = client.post(
        f"/api/boards/{board['id']}/chat",
        json={"prompt": "Update my board", "history": [{"role": "user", "content": "Earlier request"}]},
    )

    assert response.status_code == 200
    assert calls[0]["history"] == [{"role": "user", "content": "Earlier request"}]
    assert calls[0]["board"]["name"] == "Product launch"
    payload = response.json()
    assert payload["boardUpdated"] is True
    updated = payload["board"]
    assert column_by_title(updated, "Research")["id"] == discovery_id
    assert updated["cards"][card_id]["details"] == "Updated by AI"
    assert updated["cards"][card_id]["priority"] == "low"
    assert updated["cards"][card_id]["title"] == "Align roadmap themes"
    assert column_by_title(updated, "Research")["cardIds"][0] == card_id
    assert removed_id not in updated["cards"]
    created = updated["cards"][column_by_title(updated, "Backlog")["cardIds"][0]]
    assert created["title"] == "AI created card"
    assert created["priority"] == "high"
    assert created["dueDate"] == "2026-12-15"
    assert client.get(f"/api/boards/{board['id']}").json() == updated


def test_ai_move_inserts_before_existing_destination_cards(client, board, monkeypatch) -> None:
    card_id = column_by_title(board, "Backlog")["cardIds"][0]
    discovery_id = column_by_title(board, "Discovery")["id"]
    fake_ai(
        monkeypatch,
        [MoveBoardOperation(operation="move_card", card_id=card_id, column_id=discovery_id, position=0)],
    )

    response = client.post(f"/api/boards/{board['id']}/chat", json={"prompt": "Move the first card"})

    updated = response.json()["board"]
    assert column_by_title(updated, "Discovery")["cardIds"][0] == card_id
    assert card_id not in column_by_title(updated, "Backlog")["cardIds"]


def test_chat_only_response_does_not_change_board(client, board, monkeypatch) -> None:
    fake_ai(monkeypatch, [], response="No board changes.")

    response = client.post(f"/api/boards/{board['id']}/chat", json={"prompt": "Status?"})

    assert response.json() == {"response": "No board changes.", "board": None, "boardUpdated": False}
    assert client.get(f"/api/boards/{board['id']}").json() == board


@pytest.mark.parametrize(
    "updates",
    [
        [
            RenameBoardOperation(operation="rename_column", column_id="missing", title="Wrong"),
            CreateBoardOperation(operation="create_card", column_id="missing", title="Nope"),
        ],
        [EditBoardOperation(operation="edit_card", card_id="missing", title="Nope")],
        [DeleteBoardOperation(operation="delete_card", card_id="missing")],
    ],
)
def test_invalid_ai_operations_do_not_change_board(client, board, monkeypatch, updates) -> None:
    fake_ai(monkeypatch, updates)

    response = client.post(f"/api/boards/{board['id']}/chat", json={"prompt": "Make invalid changes"})

    assert response.status_code == 422
    assert client.get(f"/api/boards/{board['id']}").json() == board


def test_partially_valid_ai_batch_changes_nothing(client, board, monkeypatch) -> None:
    card_id = card_id_by_title(board, "Align roadmap themes")
    fake_ai(
        monkeypatch,
        [
            EditBoardOperation(operation="edit_card", card_id=card_id, title="Changed"),
            DeleteBoardOperation(operation="delete_card", card_id=card_id),
            MoveBoardOperation(
                operation="move_card", card_id=card_id, column_id=board["columns"][1]["id"], position=0
            ),
        ],
    )

    response = client.post(f"/api/boards/{board['id']}/chat", json={"prompt": "Edit, delete, then move"})

    assert response.status_code == 422
    assert client.get(f"/api/boards/{board['id']}").json() == board


def test_ai_cannot_touch_cards_on_another_board(client, board, monkeypatch) -> None:
    second_id = client.post("/api/boards", json={"name": "Second"}).json()["id"]
    card_id = card_id_by_title(board, "Align roadmap themes")
    fake_ai(monkeypatch, [DeleteBoardOperation(operation="delete_card", card_id=card_id)])

    response = client.post(f"/api/boards/{second_id}/chat", json={"prompt": "Delete it"})

    assert response.status_code == 422
    assert client.get(f"/api/boards/{board['id']}").json() == board
