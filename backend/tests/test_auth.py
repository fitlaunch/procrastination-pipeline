def test_routes_require_a_session(anon_client) -> None:
    assert anon_client.get("/api/auth/me").status_code == 401
    assert anon_client.get("/api/boards").status_code == 401
    assert anon_client.post("/api/cards", json={"columnId": "x", "title": "t"}).status_code == 401
    assert anon_client.get("/api/status").status_code == 200


def test_demo_user_signs_in_and_out(anon_client) -> None:
    rejected = anon_client.post("/api/auth/login", json={"username": "user", "password": "wrong"})
    assert rejected.status_code == 401
    assert rejected.json()["detail"] == "Incorrect username or password."

    signed_in = anon_client.post("/api/auth/login", json={"username": "User", "password": "password"})
    assert signed_in.status_code == 200
    assert signed_in.json() == {
        "id": "11111111-1111-4111-8111-111111111111",
        "username": "user",
        "displayName": "Demo User",
        "theme": "system",
    }
    cookie = signed_in.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    assert anon_client.get("/api/auth/me").json()["username"] == "user"

    assert anon_client.post("/api/auth/logout").status_code == 204
    assert anon_client.get("/api/auth/me").status_code == 401


def test_logout_revokes_the_session_token(client) -> None:
    token = client.cookies.get("pm_session")
    client.post("/api/auth/logout")
    client.cookies.set("pm_session", token)
    assert client.get("/api/auth/me").status_code == 401


def test_register_creates_an_account_with_a_starter_board(anon_client) -> None:
    response = anon_client.post(
        "/api/auth/register",
        json={"username": "Alice", "password": "alice-password", "displayName": "Alice A"},
    )

    assert response.status_code == 201
    assert response.json()["username"] == "alice"
    assert response.json()["displayName"] == "Alice A"
    boards = anon_client.get("/api/boards").json()
    assert [board["name"] for board in boards] == ["My first board"]
    assert boards[0]["cardCount"] == 0
    board = anon_client.get(f"/api/boards/{boards[0]['id']}").json()
    assert len(board["columns"]) == 5


def test_register_validates_input(anon_client) -> None:
    taken = anon_client.post("/api/auth/register", json={"username": "user", "password": "password1"})
    assert taken.status_code == 409
    assert taken.json()["detail"] == "That username is already taken."
    for payload in (
        {"username": "ab", "password": "long-enough"},
        {"username": "has space", "password": "long-enough"},
        {"username": "shortpw", "password": "short"},
    ):
        assert anon_client.post("/api/auth/register", json=payload).status_code == 422


def test_display_name_defaults_to_username(anon_client) -> None:
    response = anon_client.post("/api/auth/register", json={"username": "bob", "password": "bob-password"})
    assert response.json()["displayName"] == "bob"


def test_updates_profile_and_theme(client) -> None:
    response = client.patch("/api/auth/me", json={"displayName": "Dana", "theme": "dark"})

    assert response.status_code == 200
    assert response.json()["displayName"] == "Dana"
    assert response.json()["theme"] == "dark"
    assert client.get("/api/auth/me").json()["theme"] == "dark"
    assert client.patch("/api/auth/me", json={"theme": "sepia"}).status_code == 422


def test_change_password_signs_out_other_sessions(client, anon_client, database_path) -> None:
    from fastapi.testclient import TestClient
    from app.main import create_app

    with TestClient(create_app(database_path)) as second_device:
        second_device.post("/api/auth/login", json={"username": "user", "password": "password"})

        wrong = client.post(
            "/api/auth/password",
            json={"currentPassword": "nope", "newPassword": "new-password"},
        )
        assert wrong.status_code == 403
        changed = client.post(
            "/api/auth/password",
            json={"currentPassword": "password", "newPassword": "new-password"},
        )
        assert changed.status_code == 204

        assert client.get("/api/auth/me").status_code == 200
        assert second_device.get("/api/auth/me").status_code == 401
        assert second_device.post(
            "/api/auth/login", json={"username": "user", "password": "password"}
        ).status_code == 401
        assert second_device.post(
            "/api/auth/login", json={"username": "user", "password": "new-password"}
        ).status_code == 200


def test_delete_account_removes_user_data(other_client, client) -> None:
    board_id = other_client.get("/api/boards").json()[0]["id"]

    wrong = other_client.request("DELETE", "/api/auth/me", json={"password": "nope"})
    assert wrong.status_code == 403
    deleted = other_client.request("DELETE", "/api/auth/me", json={"password": "other-password"})
    assert deleted.status_code == 204

    assert other_client.get("/api/auth/me").status_code == 401
    assert other_client.post(
        "/api/auth/login", json={"username": "other", "password": "other-password"}
    ).status_code == 401
    assert client.get(f"/api/boards/{board_id}").status_code == 404
    assert client.get("/api/auth/me").status_code == 200
