import hashlib
import hmac
import os
import secrets
import sqlite3
from pathlib import Path
from uuid import uuid4


DEFAULT_DATABASE_PATH = "/data/kanban.sqlite3"
DEMO_USER_ID = "11111111-1111-4111-8111-111111111111"
DEMO_USERNAME = "user"
DEMO_PASSWORD = "password"
DEMO_DISPLAY_NAME = "Demo User"
MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"

DEFAULT_COLUMNS = ["Backlog", "Discovery", "In Progress", "Review", "Done"]

SAMPLE_CARDS = [
    (0, "Align roadmap themes", "Draft quarterly themes with impact statements and metrics.", "high"),
    (0, "Gather customer signals", "Review support tags, sales notes, and churn feedback.", "medium"),
    (1, "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs.", "medium"),
    (2, "Refine status language", "Standardize column labels and tone across the board.", "low"),
    (2, "Design card layout", "Add hierarchy and spacing for scanning dense lists.", "medium"),
    (3, "QA micro-interactions", "Verify hover, focus, and loading states.", "high"),
    (4, "Ship marketing page", "Final copy approved and asset pack delivered.", "medium"),
    (4, "Close onboarding sprint", "Document release notes and share internally.", "low"),
]

SCRYPT_PARAMS = {"n": 2**14, "r": 8, "p": 1}


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **SCRYPT_PARAMS)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, password_hash: str) -> bool:
    try:
        scheme, salt_hex, digest_hex = password_hash.split("$")
    except ValueError:
        return False
    if scheme != "scrypt":
        return False
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), **SCRYPT_PARAMS)
    return hmac.compare_digest(digest.hex(), digest_hex)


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
        seed_demo_user(connection)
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

    # Migrations rebuild tables, so foreign keys are off while they run (the
    # SQLite-documented procedure) and checked before each commit.
    connection.execute("PRAGMA foreign_keys = OFF")
    try:
        for migration_file in migration_files:
            migration_version = int(migration_file.name[:3])
            if migration_version <= version:
                continue
            if migration_version != version + 1:
                raise RuntimeError(f"Missing database migration {version + 1:03d}.")

            migration_sql = migration_file.read_text(encoding="utf-8")
            try:
                connection.executescript(f"BEGIN IMMEDIATE;\n{migration_sql}")
                violations = connection.execute("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise RuntimeError(
                        f"Migration {migration_version:03d} broke foreign key references."
                    )
                connection.execute(f"PRAGMA user_version = {migration_version}")
                connection.commit()
            finally:
                if connection.in_transaction:
                    connection.rollback()
            version = migration_version
    finally:
        connection.execute("PRAGMA foreign_keys = ON")


def create_board(
    connection: sqlite3.Connection,
    user_id: str,
    name: str,
    description: str = "",
    with_samples: bool = False,
) -> str:
    board_id = str(uuid4())
    connection.execute(
        "INSERT INTO boards (id, user_id, name, description) VALUES (?, ?, ?, ?)",
        (board_id, user_id, name, description),
    )
    column_ids = []
    for position, title in enumerate(DEFAULT_COLUMNS):
        column_id = str(uuid4())
        column_ids.append(column_id)
        connection.execute(
            "INSERT INTO columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
            (column_id, board_id, title, position),
        )

    if with_samples:
        positions = [0] * len(DEFAULT_COLUMNS)
        for column_index, title, details, priority in SAMPLE_CARDS:
            connection.execute(
                """
                INSERT INTO cards (id, column_id, title, details, priority, position)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (str(uuid4()), column_ids[column_index], title, details, priority, positions[column_index]),
            )
            positions[column_index] += 1
    return board_id


def create_user(
    connection: sqlite3.Connection,
    username: str,
    password: str,
    display_name: str,
    user_id: str | None = None,
) -> str:
    user_id = user_id or str(uuid4())
    connection.execute(
        """
        INSERT INTO users (id, username, password_hash, display_name, created_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        """,
        (user_id, username, hash_password(password), display_name),
    )
    return user_id


def seed_demo_user(connection: sqlite3.Connection) -> None:
    with connection:
        user = connection.execute(
            "SELECT id, password_hash FROM users WHERE username = ?",
            (DEMO_USERNAME,),
        ).fetchone()
        if user is None:
            user_id = create_user(
                connection, DEMO_USERNAME, DEMO_PASSWORD, DEMO_DISPLAY_NAME, DEMO_USER_ID
            )
        else:
            user_id = user["id"]
            # Databases from before accounts existed hold the demo user without a password.
            if not user["password_hash"]:
                connection.execute(
                    "UPDATE users SET password_hash = ?, display_name = ? WHERE id = ?",
                    (hash_password(DEMO_PASSWORD), DEMO_DISPLAY_NAME, user_id),
                )

        has_board = connection.execute(
            "SELECT 1 FROM boards WHERE user_id = ?", (user_id,)
        ).fetchone()
        if user is None and has_board is None:
            create_board(connection, user_id, "Product launch", with_samples=True)
