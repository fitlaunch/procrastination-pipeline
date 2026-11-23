# Backend

This directory contains the FastAPI backend.

- Use Python 3.13+.
- Use `uv` for dependency and environment management.
- Use FastAPI and Uvicorn.
- Keep API routes in `app/main.py`; database setup lives in `app/database.py`, and request/response models live in `app/schemas.py`.
- Store numbered SQLite migrations in `migrations/`.
- Add pytest coverage under `tests/`.
- Read runtime configuration from environment variables.