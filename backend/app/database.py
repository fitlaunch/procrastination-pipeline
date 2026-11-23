import os
import sqlite3
from pathlib import Path
from uuid import uuid4


DEFAULT_DATABASE_PATH = "/data/kanban.sqlite3"
DEMO_USER_ID = "11111111-1111-4111-8111-111111111111"
DEMO_USERNAME = "user"
MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"

INITIAL_COLUMNS = [
    (0, "Backlog"),
    (1, "Discovery"),
    (2, "In Progress"),
    (3, "Review"),
    (4, "Done"),
]

INITIAL_CARDS = [
    (0, 0, "Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
    (0, 1, "Gather customer signals", "Review support tags, sales notes, and churn feedback."),
    (1, 0, "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
    (2, 0, "Refine status language", "Standardize column labels and tone across the board."),
    (2, 1, "Design card layout", "Add hierarchy and spacing for scanning dense lists."),
    (3, 0, "QA micro-interactions", "Verify hover, focus, and loading states."),
    (4, 0, "Ship marketing page", "Final copy approved and asset pack delivered."),
    (4, 1, "Close onboarding sprint", "Document release notes and share internally."),
]


def resolve_database_path(database_path: str | Path | None = None) -> Path:
    return Path(database_path or os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH))


def connect(database_path: str | Path | None = None) -> sqlite3.Connection:
    path = resolve_database_path(database_path)
    if str(path) != ":memory:":
        path.parent.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(path, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_database(database_path: str | Path | None = None) -> None:
    connection = connect(database_path)
    try:
        apply_migrations(connection)
        seed_demo_board(connection)
    finally:
        connection.close()


def apply_migrations(connection: sqlite3.Connection) -> None:
    migration_files = sorted(MIGRATIONS_DIR.glob("[0-9][0-9][0-9]_*.sql"))
    if not migration_files:
        raise RuntimeError(f"No database migrations found in {MIGRATIONS_DIR}.")

    version = connection.execute("PRAGMA user_version").fetchone()[0]
    latest_version = int(migration_files[-1].name[:3])
    if version > latest_version:
        raise RuntimeError(
            f"Database schema version {version} is newer than supported version {latest_version}."
        )

    for migration_file in migration_files:
        migration_version = int(migration_file.name[:3])
        if migration_version <= version:
            continue
        if migration_version != version + 1:
            raise RuntimeError(f"Missing database migration {version + 1:03d}.")

        migration_sql = migration_file.read_text(encoding="utf-8")
        try:
            connection.executescript(
                "BEGIN IMMEDIATE;\n"
                f"{migration_sql}\n"
                f"PRAGMA user_version = {migration_version};\n"
                "COMMIT;"
            )
        finally:
            if connection.in_transaction:
                connection.rollback()
        version = migration_version


def seed_demo_board(connection: sqlite3.Connection) -> None:
    with connection:
        connection.execute(
            """
            INSERT INTO users (id, username)
            VALUES (?, ?)
            ON CONFLICT(username) DO NOTHING
            """,
            (DEMO_USER_ID, DEMO_USERNAME),
        )
        user = connection.execute(
            "SELECT id FROM users WHERE username = ?",
            (DEMO_USERNAME,),
        ).fetchone()
        if user is None:
            raise RuntimeError("Unable to initialize the demo user.")

        existing_board = connection.execute(
            "SELECT id FROM boards WHERE user_id = ?",
            (user["id"],),
        ).fetchone()
        if existing_board is not None:
            return

        board_id = str(uuid4())
        connection.execute(
            "INSERT INTO boards (id, user_id) VALUES (?, ?)",
            (board_id, user["id"]),
        )

        column_ids: dict[int, str] = {}
        for position, title in INITIAL_COLUMNS:
            column_id = str(uuid4())
            column_ids[position] = column_id
            connection.execute(
                """
                INSERT INTO columns (id, board_id, title, position)
                VALUES (?, ?, ?, ?)
                """,
                (column_id, board_id, title, position),
            )

        for column_position, card_position, title, details in INITIAL_CARDS:
            connection.execute(
                """
                INSERT INTO cards (id, column_id, title, details, position)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    str(uuid4()),
                    column_ids[column_position],
                    title,
                    details,
                    card_position,
                ),
            )
