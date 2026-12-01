---
name: docker-tests
description: Run this project's backend, frontend unit, lint, build, Playwright E2E, and live OpenRouter tests inside Docker containers (the dev machine has no local uv, Node, or Python).
---

# Running tests in Docker

These PowerShell commands, run from the repo root, copy sources into throwaway containers so nothing (`.venv`, `node_modules`, caches) is written to the project. E2E runs against a separate `pm-test-app` container because the tests create accounts, boards, and cards; never point them at `pm-app`, which holds the user's real data in `pm-data`.

```powershell
# Backend pytest
docker run --rm -v "${PWD}\backend:/src:ro" -e UV_PROJECT_ENVIRONMENT=/venv -e PYTHONDONTWRITEBYTECODE=1 ghcr.io/astral-sh/uv:python3.13-bookworm-slim sh -c "cp -r /src /app && cd /app && rm -rf .venv && uv sync --locked -q && uv run pytest -q -p no:cacheprovider --cov=app --cov-report=term-missing"

# Frontend Vitest + ESLint
docker run --rm -v "${PWD}\frontend:/src:ro" node:22-alpine sh -c "mkdir /app && cd /src && tar cf - --exclude=node_modules --exclude=out --exclude=test-results --exclude=.next . | tar xf - -C /app && cd /app && npm ci --silent && npm run test:coverage && npm run lint"

# Build (includes the static Next.js build), then Playwright E2E against a throwaway app container
docker build -t pm-app:test .
docker network create pm-test-net
docker run -d --name pm-test-app --network pm-test-net --env-file .env -p 127.0.0.1:8001:8000 pm-app:test
docker run --rm --network pm-test-net --ipc=host -v "${PWD}\frontend:/src:ro" -e PLAYWRIGHT_BASE_URL=http://pm-test-app:8000 -e CI=1 mcr.microsoft.com/playwright:v1.58.0-noble sh -c "mkdir /app && cd /src && tar cf - --exclude=node_modules --exclude=out --exclude=test-results --exclude=.next . | tar xf - -C /app && cd /app && npm ci --silent && npx playwright test --reporter=line"

# Live OpenRouter checks (manual, not in the automated suites): sign in, then chat on the first board
$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
Invoke-RestMethod -Method Post -Uri http://localhost:8001/api/auth/login -WebSession $s -ContentType application/json -Body '{"username":"user","password":"password"}'
$board = (Invoke-RestMethod -Uri http://localhost:8001/api/boards -WebSession $s)[0].id
Invoke-RestMethod -Method Post -Uri "http://localhost:8001/api/boards/$board/chat" -WebSession $s -ContentType application/json -Body '{"prompt":"What is 2+2? Reply with just the number."}'

# Clean up
docker rm -f pm-test-app; docker network rm pm-test-net; docker rmi pm-app:test
```

Keep the Playwright image tag in step with `@playwright/test` in `frontend/package-lock.json`. From Git Bash, prefix each `docker run` with `MSYS_NO_PATHCONV=1` and use `$(pwd -W)` instead of `${PWD}`.
