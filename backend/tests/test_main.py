import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.database import connect
from app.main import create_app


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
