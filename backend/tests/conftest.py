import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def database_path(tmp_path):
    return tmp_path / "kanban.sqlite3"


@pytest.fixture
def anon_client(database_path):
    with TestClient(create_app(database_path)) as test_client:
        yield test_client


@pytest.fixture
def client(anon_client):
    response = anon_client.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert response.status_code == 200
    return anon_client


@pytest.fixture
def other_client(database_path, client):
    with TestClient(create_app(database_path)) as test_client:
        response = test_client.post(
            "/api/auth/register",
            json={"username": "other", "password": "other-password"},
        )
        assert response.status_code == 201
        yield test_client


@pytest.fixture
def board_id(client):
    return client.get("/api/boards").json()[0]["id"]


@pytest.fixture
def board(client, board_id):
    return client.get(f"/api/boards/{board_id}").json()


def column_by_title(board, title):
    return next(column for column in board["columns"] if column["title"] == title)


def card_id_by_title(board, title):
    return next(card_id for card_id, card in board["cards"].items() if card["title"] == title)
