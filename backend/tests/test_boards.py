from conftest import card_id_by_title, column_by_title


def test_root_serves_static_html(anon_client) -> None:
    response = anon_client.get("/")
    assert response.status_code == 200
    assert "<html" in response.text.lower()


def test_status_api(anon_client) -> None:
    assert anon_client.get("/api/status").json() == {"status": "ok"}


def test_demo_board_is_seeded(board) -> None:
    assert board["name"] == "Product launch"
    assert [column["title"] for column in board["columns"]] == [
        "Backlog",
        "Discovery",
        "In Progress",
        "Review",
        "Done",
    ]
    assert len(board["cards"]) == 8
    card = board["cards"][card_id_by_title(board, "Align roadmap themes")]
    assert card["priority"] == "high"
    assert card["dueDate"] is None


def test_creates_renames_and_deletes_boards(client) -> None:
    created = client.post("/api/boards", json={"name": "Website", "description": "Relaunch"})
    assert created.status_code == 201
    summary = created.json()
    assert summary["name"] == "Website"
    assert summary["description"] == "Relaunch"
    assert summary["cardCount"] == 0

    boards = client.get("/api/boards").json()
    assert [board["name"] for board in boards] == ["Product launch", "Website"]
    assert boards[0]["cardCount"] == 8

    renamed = client.patch(f"/api/boards/{summary['id']}", json={"name": "Site v2"})
    assert renamed.json()["name"] == "Site v2"
    assert renamed.json()["description"] == "Relaunch"
    assert client.patch(f"/api/boards/{summary['id']}", json={"name": " "}).status_code == 422
    assert client.post("/api/boards", json={"name": ""}).status_code == 422

    assert client.delete(f"/api/boards/{summary['id']}").status_code == 204
    assert client.get(f"/api/boards/{summary['id']}").status_code == 404
    assert len(client.get("/api/boards").json()) == 1


def test_users_cannot_see_or_change_each_others_boards(client, other_client, board) -> None:
    card_id = card_id_by_title(board, "Align roadmap themes")
    column_id = board["columns"][0]["id"]
    other_board_id = other_client.get("/api/boards").json()[0]["id"]

    assert len(other_client.get("/api/boards").json()) == 1
    assert other_client.get(f"/api/boards/{board['id']}").status_code == 404
    assert other_client.patch(f"/api/boards/{board['id']}", json={"name": "x"}).status_code == 404
    assert other_client.delete(f"/api/boards/{board['id']}").status_code == 404
    assert other_client.put(f"/api/columns/{column_id}", json={"title": "x"}).status_code == 404
    assert other_client.delete(f"/api/columns/{column_id}").status_code == 404
    assert other_client.post(f"/api/columns/{column_id}/move", json={"position": 0}).status_code == 404
    assert other_client.post(f"/api/boards/{board['id']}/columns", json={"title": "x"}).status_code == 404
    assert other_client.post("/api/cards", json={"columnId": column_id, "title": "x"}).status_code == 404
    assert other_client.put(f"/api/cards/{card_id}", json={"title": "x", "details": ""}).status_code == 404
    assert other_client.delete(f"/api/cards/{card_id}").status_code == 404
    assert other_client.post(
        f"/api/cards/{card_id}/move", json={"columnId": column_id, "position": 0}
    ).status_code == 404
    assert other_client.post(
        f"/api/boards/{board['id']}/chat", json={"prompt": "hi"}
    ).status_code == 404
    assert client.get(f"/api/boards/{other_board_id}").status_code == 404

    assert client.get(f"/api/boards/{board['id']}").json() == board


def test_adds_renames_reorders_and_deletes_columns(client, board) -> None:
    board_id = board["id"]
    added = client.post(f"/api/boards/{board_id}/columns", json={"title": "Blocked"})
    assert added.status_code == 201
    column_id = added.json()["id"]
    assert added.json() == {"id": column_id, "title": "Blocked", "cardIds": []}

    assert client.put(f"/api/columns/{column_id}", json={"title": "On hold"}).status_code == 204
    assert client.put(f"/api/columns/{column_id}", json={"title": "  "}).status_code == 422
    assert client.put("/api/columns/missing", json={"title": "x"}).status_code == 404

    assert client.post(f"/api/columns/{column_id}/move", json={"position": 1}).status_code == 204
    titles = [column["title"] for column in client.get(f"/api/boards/{board_id}").json()["columns"]]
    assert titles == ["Backlog", "On hold", "Discovery", "In Progress", "Review", "Done"]
    assert client.post(f"/api/columns/{column_id}/move", json={"position": 6}).status_code == 422

    backlog_id = column_by_title(board, "Backlog")["id"]
    assert client.delete(f"/api/columns/{backlog_id}").status_code == 204
    updated = client.get(f"/api/boards/{board_id}").json()
    assert [column["title"] for column in updated["columns"]][:2] == ["On hold", "Discovery"]
    assert "Align roadmap themes" not in [card["title"] for card in updated["cards"].values()]


def test_cannot_delete_the_last_column(client) -> None:
    board_id = client.post("/api/boards", json={"name": "Tiny"}).json()["id"]
    columns = client.get(f"/api/boards/{board_id}").json()["columns"]
    for column in columns[:-1]:
        assert client.delete(f"/api/columns/{column['id']}").status_code == 204

    response = client.delete(f"/api/columns/{columns[-1]['id']}")
    assert response.status_code == 422
    assert response.json()["detail"] == "A board needs at least one column."


def test_creates_updates_and_deletes_cards(client, board) -> None:
    backlog_id = column_by_title(board, "Backlog")["id"]

    created = client.post(
        "/api/cards",
        json={
            "columnId": backlog_id,
            "title": "New card",
            "details": "Initial notes",
            "priority": "high",
            "dueDate": "2026-12-24",
            "position": 1,
        },
    )

    assert created.status_code == 201
    card = created.json()
    assert card["priority"] == "high"
    assert card["dueDate"] == "2026-12-24"
    updated_board = client.get(f"/api/boards/{board['id']}").json()
    assert column_by_title(updated_board, "Backlog")["cardIds"][1] == card["id"]

    updated = client.put(
        f"/api/cards/{card['id']}",
        json={"title": "Updated card", "details": "Updated notes", "priority": "low", "dueDate": None},
    )
    assert updated.status_code == 200
    assert updated.json() == {
        "id": card["id"],
        "title": "Updated card",
        "details": "Updated notes",
        "priority": "low",
        "dueDate": None,
    }

    assert client.delete(f"/api/cards/{card['id']}").status_code == 204
    assert client.delete(f"/api/cards/{card['id']}").status_code == 404
    for payload in (
        {"columnId": backlog_id, "title": "  "},
        {"columnId": backlog_id, "title": "x", "priority": "urgent"},
        {"columnId": backlog_id, "title": "x", "dueDate": "not-a-date"},
        {"columnId": backlog_id, "title": "x", "position": 9},
    ):
        assert client.post("/api/cards", json=payload).status_code == 422
    assert client.post("/api/cards", json={"columnId": "missing", "title": "x"}).status_code == 404


def test_moves_and_reorders_cards(client, board) -> None:
    backlog = column_by_title(board, "Backlog")
    discovery = column_by_title(board, "Discovery")
    card_id = card_id_by_title(board, "Align roadmap themes")

    moved = client.post(f"/api/cards/{card_id}/move", json={"columnId": discovery["id"], "position": 0})

    assert moved.status_code == 200
    updated = client.get(f"/api/boards/{board['id']}").json()
    assert column_by_title(updated, "Backlog")["cardIds"] == backlog["cardIds"][1:]
    assert column_by_title(updated, "Discovery")["cardIds"][0] == card_id

    reordered = client.post(f"/api/cards/{card_id}/move", json={"columnId": discovery["id"], "position": 1})
    assert reordered.status_code == 200
    updated = client.get(f"/api/boards/{board['id']}").json()
    assert column_by_title(updated, "Discovery")["cardIds"][-1] == card_id

    assert client.post(
        f"/api/cards/{card_id}/move", json={"columnId": "missing-column", "position": 0}
    ).status_code == 404
    assert client.post(
        f"/api/cards/{card_id}/move", json={"columnId": discovery["id"], "position": 10}
    ).status_code == 422


def test_cards_cannot_move_between_boards(client, board) -> None:
    other_board_id = client.post("/api/boards", json={"name": "Second"}).json()["id"]
    other_column_id = client.get(f"/api/boards/{other_board_id}").json()["columns"][0]["id"]
    card_id = card_id_by_title(board, "Align roadmap themes")

    response = client.post(f"/api/cards/{card_id}/move", json={"columnId": other_column_id, "position": 0})

    assert response.status_code == 422
    assert client.get(f"/api/boards/{board['id']}").json() == board
