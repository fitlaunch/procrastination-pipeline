import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import (
    DEMO_USER_ID,
    MIGRATIONS_DIR,
    apply_migrations,
    connect,
    hash_password,
    verify_password,
)
from app.main import create_app
from conftest import column_by_title


def login(test_client: TestClient) -> None:
    test_client.post("/api/auth/login", json={"username": "user", "password": "password"})


def test_database_is_created_with_foreign_keys(database_path, client) -> None:
    assert database_path.exists()
    connection = connect(database_path)
    try:
        assert connection.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 2
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO boards (id, user_id, name) VALUES ('orphan', 'missing-user', 'x')"
            )
    finally:
        connection.close()


def test_passwords_are_salted_hashes() -> None:
    first = hash_password("password")
    assert first != hash_password("password")
    assert "password" not in first
    assert verify_password("password", first)
    assert not verify_password("Password", first)
    assert not verify_password("password", "")


def test_board_changes_survive_restart(database_path) -> None:
    with TestClient(create_app(database_path)) as first_client:
        login(first_client)
        board_id = first_client.get("/api/boards").json()[0]["id"]
        board = first_client.get(f"/api/boards/{board_id}").json()
        backlog_id = column_by_title(board, "Backlog")["id"]
        first_client.put(f"/api/columns/{backlog_id}", json={"title": "Queued"})
        first_client.post("/api/cards", json={"columnId": backlog_id, "title": "Persistent card"})

    with TestClient(create_app(database_path)) as restarted_client:
        login(restarted_client)
        board = restarted_client.get(f"/api/boards/{board_id}").json()
        assert len(column_by_title(board, "Queued")["cardIds"]) == 3
        assert len(restarted_client.get("/api/boards").json()) == 1


def test_deleting_every_demo_board_does_not_reseed(database_path) -> None:
    with TestClient(create_app(database_path)) as first_client:
        login(first_client)
        board_id = first_client.get("/api/boards").json()[0]["id"]
        first_client.delete(f"/api/boards/{board_id}")

    with TestClient(create_app(database_path)) as restarted_client:
        login(restarted_client)
        assert restarted_client.get("/api/boards").json() == []


def test_upgrades_a_version_one_database_without_losing_data(database_path) -> None:
    connection = sqlite3.connect(database_path)
    connection.executescript(
        (MIGRATIONS_DIR / "001_initial.sql").read_text(encoding="utf-8")
        + f"""
        PRAGMA user_version = 1;
        INSERT INTO users (id, username) VALUES ('{DEMO_USER_ID}', 'user');
        INSERT INTO boards (id, user_id) VALUES ('board-1', '{DEMO_USER_ID}');
        INSERT INTO columns (id, board_id, title, position) VALUES ('col-1', 'board-1', 'Todo', 0);
        INSERT INTO cards (id, column_id, title, details, position)
        VALUES ('card-1', 'col-1', 'Legacy card', 'Kept', 0);
        """
    )
    connection.close()

    with TestClient(create_app(database_path)) as upgraded_client:
        login(upgraded_client)
        boards = upgraded_client.get("/api/boards").json()
        assert [(board["id"], board["name"], board["cardCount"]) for board in boards] == [
            ("board-1", "My board", 1)
        ]
        board = upgraded_client.get("/api/boards/board-1").json()
        assert board["cards"]["card-1"] == {
            "id": "card-1",
            "title": "Legacy card",
            "details": "Kept",
            "priority": "medium",
            "dueDate": None,
        }
        added = upgraded_client.post("/api/boards/board-1/columns", json={"title": "Sixth"})
        assert added.status_code == 201


def test_rejects_a_database_newer_than_the_code(tmp_path: Path) -> None:
    connection = connect(tmp_path / "future.sqlite3")
    try:
        connection.execute("PRAGMA user_version = 99")
        with pytest.raises(RuntimeError, match="newer than supported"):
            apply_migrations(connection)
    finally:
        connection.close()
