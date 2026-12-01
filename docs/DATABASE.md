# Database approach

The schema is in [kanban-schema.json](./kanban-schema.json).

## SQLite

Use Python's built-in `sqlite3` module; no ORM or additional database service is needed. Read `DATABASE_PATH` from the environment, defaulting to `/data/kanban.sqlite3` in Docker. Mount a named Docker volume called `pm-data` at `/data` so data survives container removal and recreation. Create the parent directory and database file when they do not exist.

Enable `PRAGMA foreign_keys = ON` on every connection. Keep writes in short transactions. Deleting a user cascades to sessions, boards, columns, and cards; deleting a board or column cascades to what it contains. Column and card positions are zero-based and unique within their board or column.

## Accounts and sessions

Passwords are stored as salted scrypt hashes (`hashlib.scrypt`, standard library). Signing in or registering creates a random session token, sent to the browser as an `HttpOnly`, `SameSite=Lax` cookie named `pm_session` and stored only as a SHA-256 hash with a 30-day expiry. Every API route except `/api/status` and the sign-in/register routes resolves the user from that cookie; boards, columns, and cards belong to the signed-in user, and other users' IDs return 404. Changing the password signs out the account's other sessions.

## Initialization and seed data

On startup, apply pending migrations and ensure the demo user (`user` / `password`) exists. When the demo user is first created it gets a "Product launch" board with five columns and eight sample cards. Never reseed a user who already exists, even if they deleted every board. New registered users get an empty "My first board" with the five default columns.

## Migrations

Numbered SQL migrations live under `backend/migrations/`. `PRAGMA user_version` is the applied schema version. At startup each pending migration runs in its own transaction with foreign keys off (the SQLite-documented way to rebuild tables), `PRAGMA foreign_key_check` must pass, and only then does `user_version` advance and the transaction commit. A failed migration rolls back and stops startup; the database is never dropped or recreated.

- `001_initial.sql`: users, one board per user, five fixed columns, cards.
- `002_accounts_and_boards.sql`: password hashes, display names, theme preference, sessions, multiple named boards per user, variable columns, card priority and due date. Existing boards are kept and named "My board".

## Security limits

The app is built for local use. Cookies are not marked `Secure` because the app is served over plain HTTP on localhost, and there is no rate limiting on sign-in. Put it behind HTTPS and add rate limiting before exposing it to an untrusted network.
