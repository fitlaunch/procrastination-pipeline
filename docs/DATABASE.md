# Database approach

The proposed schema is in [kanban-schema.json](./kanban-schema.json).

## SQLite

Use Python's built-in `sqlite3` module; no ORM or additional database service is needed for this local MVP. Read `DATABASE_PATH` from the environment, defaulting to `/data/kanban.sqlite3` in Docker. Mount a named Docker volume called `pm-data` at `/data` so board changes survive container removal and recreation. Create the parent directory and database file when they do not exist.

Enable `PRAGMA foreign_keys = ON` on every connection. Keep writes in short transactions. User deletion cascades to its board, columns, and cards. Column and card positions are zero-based; positions within each board or column are unique.

## Initialization and seed data

On startup, apply pending schema migrations and ensure the demo user (`user`) exists. Create its board, five columns, and eight sample cards only when that board does not exist. Never reseed or replace a board that already contains user changes.

The five columns have fixed positions, can be renamed, and cannot be added, removed, or reordered. Cards can be created, edited, deleted, reordered, and moved between the board's columns. Card moves update their column and position together in a transaction.

## Migrations

Store numbered SQL migrations under `backend/migrations/`. Use `PRAGMA user_version` as the applied schema version. At startup, apply each migration after the current version in order, within a transaction, and advance `user_version` only when that migration succeeds. Do not silently drop or recreate an existing database if a migration fails.

## MVP identity limit

The database stores a user identity and board ownership, not the demo password. The current sign-in is a client-side demo gate. Backend routes must resolve the MVP request to the seeded demo user rather than trusting a user ID from the browser. This setup is for local use and is not suitable for exposure to an untrusted network; real authentication and API authorization are outside this schema approval.
