# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read `AGENTS.md` (root) first: it holds the business requirements, technical decisions, color scheme, and coding standards (keep it simple, no over-engineering, no emojis, prove root cause before fixing). Subdirectory `AGENTS.md` files in `backend/`, `frontend/`, and `scripts/` add local conventions. `docs/PLAN.md` tracks phased progress (Parts 1-12 complete); `docs/DATABASE.md` and `docs/kanban-schema.json` describe the data model.

## Running and testing

The dev machine has only Docker: no local `uv`, Node, or Python. Run every test suite in containers using the `docker-tests` skill. Never run E2E tests against `pm-app`: they create accounts and boards, and `pm-app` holds the user's real data in the `pm-data` volume. Each E2E test registers its own throwaway account (see `frontend/tests/helpers.ts`), so tests do not depend on or change the demo user's boards.

The frontend calls the API with relative paths (`/api/...`) and has no dev proxy, so E2E flows that touch the board or chat need the backend serving the same origin (point `PLAYWRIGHT_BASE_URL` at a Docker app).

## Architecture

- **Single container**: the Dockerfile builds the Next.js app as a static export, copies it to `/app/static`, and FastAPI mounts it at `/` after the API router. `backend/static/index.html` is only a placeholder for running the backend outside Docker.
- **Identity**: accounts live in SQLite with scrypt password hashes. Signing in sets an HttpOnly `pm_session` cookie; `get_current_user` resolves it on every API route, and every board, column, and card query is scoped to that user (other users' IDs return 404).
- **AI chat flow**: `POST /api/boards/{id}/chat` sends that board's JSON plus conversation history to OpenRouter requesting Structured Outputs (a reply plus optional board updates). `validate_board_updates` checks all operations before `apply_board_updates` persists them, so invalid AI output never partially corrupts the board.

Backend tests mock HTTP only at the OpenRouter boundary; live OpenRouter checks require `OPENROUTER_API_KEY` from `.env`.
