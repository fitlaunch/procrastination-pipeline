from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_root_serves_hello_world() -> None:
    response = client.get("/")

    assert response.status_code == 200
    assert "Hello World" in response.text


def test_status_api() -> None:
    response = client.get("/api/status")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
