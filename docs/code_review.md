# Code Review

Date: 2026-11-30. Scope: the whole repository at commit `78537f9`, covering backend (`backend/app`, migrations, tests), frontend (`frontend/src`, Playwright tests), Docker, and scripts.

## Summary

The MVP is in good shape. The code is small, readable, and follows the plan. Board writes run in transactions, AI output is checked before any change is saved, and every suite passes (15 backend, 17 frontend unit, 23 E2E; see `docs/PLAN.md`). No critical defects were found.

The two findings worth fixing first:

1. The app is reachable from other machines on the network. Anyone there can change the board and spend OpenRouter credit, because the API has no authentication (F1).
2. Fast drag-and-drop can leave the screen out of sync with the saved board (F2).

The rest are small correctness gaps, simplifications, and housekeeping.

Severity scale: **Medium** (wrong behavior or exposure a user can hit), **Low** (edge case or degraded experience), **Nit** (simplification or housekeeping with no user impact).

## Findings

### Medium

**F1. App is exposed on all network interfaces, and the API has no authentication**
- Where: `scripts/start.ps1:8`, `scripts/start.sh:7` (`-p 8000:8000`).
- Issue: `-p 8000:8000` publishes the port on every host interface, not just localhost. The API trusts every request (sign-in is a client-side gate only, by design), so any device on the same network can read and change the board and call `POST /api/chat`, which spends OpenRouter credit. `docs/DATABASE.md` already says this setup is not suitable for an untrusted network, but the scripts do not enforce it.
- Action: publish on loopback only, `-p 127.0.0.1:8000:8000`, in both start scripts.
- Status: fixed. Both start scripts and the `docker-tests` skill's test container now bind to `127.0.0.1`.

**F2. Fast drag-and-drop can leave the board display out of sync**
- Where: `frontend/src/components/KanbanBoard.tsx:108-133`.
- Issue: `handleDragEnd` works out `nextColumns` from the `board` captured at drag time. After the server responds, it replaces `columns` with that snapshot. When two drags overlap, or an AI refresh lands while a move is in flight, the later response overwrites the earlier one with stale columns. The server ends up correct but the screen does not, until reload. Also, the card snaps back to its old spot while the request is pending, because nothing updates until the server responds.
- Action: apply the move with a functional update at drag end, `setBoard(prev => ({ ...prev, columns: moveCard(prev.columns, activeId, overId) }))`, then call the API. On failure, call `refreshBoard()` to resync. This also removes the snap-back.
- Status: fixed. The move now updates the screen as soon as the card is dropped. On failure the board reloads from the server and the error stays visible; it uses `getBoard` directly, because `refreshBoard()` would clear the error. New E2E tests: "keeps overlapping card moves in sync" holds the first of two moves until the second finishes (it fails on the old code and passes on the fix), and "restores a card and reports the error when a move fails".

### Low

**F3. Validation errors are shown to the user as raw JSON**
- Where: `frontend/src/lib/api.ts:25-37`, triggered from `frontend/src/components/KanbanCard.tsx:28-34`.
- Issue: FastAPI returns validation errors (422) with `detail` as an array. `request()` only reads string details, so it falls back to showing the raw response body. One way to trigger it: edit a card and set the title to spaces only. The input's `required` check passes, `title.trim()` sends `""`, and the user sees a JSON blob. `NewCardForm` guards against an empty trimmed title; `KanbanCard` does not.
- Action: skip the submit in `KanbanCard.handleSubmit` when `title.trim()` is empty, as `NewCardForm` does. In `api.ts`, use a generic message when `detail` is not a string.

**F4. Two simultaneous writes to one column can fail with a 500**
- Where: `backend/app/main.py:329-355` (`create_card`), and the same pattern in `move_card` and `apply_board_updates`.
- Issue: Python's `sqlite3` starts the transaction only at the first write. Each mutation reads the column's card positions first, then writes. Two concurrent requests on the same column can both read position `n` and both insert there, so `UNIQUE(column_id, position)` raises `IntegrityError`, which becomes an unhandled 500. Separately, `apply_board_updates` validates outside the write transaction. Unlikely with one user, since the add form disables itself while saving; this is from reading the code, not reproduced.
- Action: start each mutation with `BEGIN IMMEDIATE` so the read and write share one lock. The simplest form is `connection.execute("BEGIN IMMEDIATE")` at the top of each `with connection:` block, and around validate-plus-apply in `apply_board_updates`.

**F5. Structured output schema uses `oneOf`**
- Where: `backend/app/openrouter.py:69`.
- Issue: OpenAI-style strict structured outputs document `anyOf` for unions, not `oneOf`. The live tests pass with the current OpenRouter provider, but a provider that enforces the strict subset could reject the schema or ignore it.
- Action: change `oneOf` to `anyOf`. The four branches are already disjoint because of the `operation` const.

**F6. Chat history grows without limit**
- Where: `frontend/src/components/ChatSidebar.tsx:143`, `backend/app/schemas.py:55`.
- Issue: every message resends the whole conversation plus the full board, so long chats get slower and cost more per request with no cap.
- Action: send only the last N messages, for example 20, from the frontend.
- Status: fixed. `ChatSidebar` sends the last 20 history messages (`MAX_HISTORY_MESSAGES`); the full conversation stays visible in the sidebar. Covered by a new Vitest case.

**F7. Cards cannot be moved with the keyboard**
- Where: `frontend/src/components/KanbanBoard.tsx:43-47`.
- Issue: only `PointerSensor` is registered, yet each card gets `role="button"` and a tab stop from `useSortable` attributes. Keyboard users can focus a card but cannot move it.
- Action: add `useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })`.

**F8. Chat history survives logout**
- Where: `frontend/src/components/AuthGate.tsx:42-45`, `frontend/src/components/ChatSidebar.tsx:18`.
- Issue: sign-in uses `sessionStorage` but chats are in `localStorage` under one fixed key, so logging out leaves every saved chat visible to the next person who signs in on that browser. That is acceptable for the single-user MVP, but it will need scoping when real users arrive.
- Action: none now. When multi-user sign-in lands, key chat storage by user, or clear it on logout.
- Status: limited. Logout now removes saved chats from `localStorage`; the `AuthGate` logout test checks this. Keying chats by user is still open for multi-user sign-in.

**F9. `frontend/README.md` gives a run command that cannot load the board**
- Where: `frontend/README.md`.
- Issue: `npm run dev` starts Next.js without the backend. The frontend calls relative `/api/...` paths with no proxy, so the board fails to load.
- Action: point to the root README's Docker scripts, or delete the file and rely on the root README.
- Status: fixed. The README now points to the Docker scripts and shows E2E runs against a throwaway container via `PLAYWRIGHT_BASE_URL`.

### Nits

**F10. Placeholder text is saved as real card data.** `KanbanBoard.tsx:156` sends `details || "No details yet."`, so the placeholder is stored in the database and the AI sees it as content, while AI-created cards can have empty details. Action: send `details` as entered and show the placeholder only in `KanbanCard` when `details` is empty.

**F11. The chat refetches a board it already has.** `ChatSidebar.tsx:163-165` calls `onBoardUpdated()`, which issues `GET /api/board`, even though `POST /api/chat` already returns the updated `board`. Action: pass `result.board` up and `setBoard` it directly.

**F12. A `try/except` that does nothing.** `main.py:288-291` catches `HTTPException` only to re-raise it. Action: delete the `try/except`.

**F13. The root route is redundant.** `main.py:258-260` serves `index.html` at `/`, which the `StaticFiles(..., html=True)` mount already does. Action: delete the route. Keep `test_root_serves_hello_world` passing through the mount, or update it.

**F14. The environment-variable fallback is duplicated.** `main.py:463-465` repeats the `DATABASE_PATH` fallback that `resolve_database_path` already applies. Action: `resolve_database_path(database_path)`.

**F15. Unclear placeholder in validation.** `main.py:178` inserts `f"ai:{len(updates)}"` as a stand-in ID, the same value for every create in a batch. It works because only the list length matters, but it reads like a bug. Action: use a plain constant such as `"new-card"`.

**F16. Dead and misplaced frontend code.** `lib/kanban.ts:164-168` `createId` is unused. `initialData` (`lib/kanban.ts:18-72`) is used only by tests, and the database seed now owns the demo data. Action: delete `createId` and move `initialData` into a test fixture.

**F17. Column rename only saves on blur.** In `KanbanColumn.tsx:44-62`, pressing Enter does nothing. Action: blur the input on Enter.

**F18. Housekeeping.**
- `frontend/test-results/.last-run.json` is committed. Add `frontend/test-results/` to `.gitignore` and remove the file from git.
- `httpx` is listed in both `dependencies` and the `dev` group in `backend/pyproject.toml`; remove it from `dev`.
- Backend tests warn that `starlette.testclient` with `httpx` is deprecated in favor of `httpx2`; follow up when upgrading FastAPI.
- `openrouter.py:156-159` drops the upstream error body, which makes OpenRouter failures hard to diagnose. Log the response text server-side.

## Test coverage notes

- Backend coverage of routes, ordering, migrations, and AI validation is thorough.
- The E2E AI test (`frontend/tests/kanban.spec.ts:219`) mocks both `/api/chat` and `/api/board`, so the real AI-to-database-to-screen path is covered only by the manual live checks. That is acceptable, since it avoids paid, nondeterministic calls in CI.
- `test_root_serves_hello_world` asserts the placeholder `backend/static/index.html`, not the real app, and the real app's `/` is covered by E2E.
- E2E tests share one database with no reset between tests, so they rely on running in file order against a fresh database (the `docker-tests` skill does this).
- F2 is now covered by two E2E tests. No test covers F3 (whitespace-only edit) yet; add a Vitest case with that fix.

## Action plan

In priority order:

- [x] F1: bind the port to `127.0.0.1` in `scripts/start.ps1` and `scripts/start.sh`.
- [x] F2: functional optimistic update in `handleDragEnd`, with a resync on failure, plus E2E coverage.
- [ ] F3: guard the empty trimmed title in `KanbanCard`; generic message for non-string `detail` in `api.ts`, plus a Vitest case.
- [ ] F4: `BEGIN IMMEDIATE` in mutating routes and `apply_board_updates`.
- [ ] F5: `oneOf` to `anyOf` in the OpenRouter schema; rerun the live checks.
- [x] F6: cap chat history sent to the backend (last 20 messages).
- [ ] F7: add `KeyboardSensor`.
- [x] F9: fix `frontend/README.md`.
- [ ] F10-F18: simplifications and housekeeping, in one cleanup commit.
- [x] F8 (limited): clear saved chats on logout. Key chats by user when multi-user sign-in is built.

On 2026-11-30, after the F1, F2, F6, F8 and F9 fixes: 18 frontend unit tests and 25 E2E tests passed, and lint and the static build were clean. The backend was not changed.

## Second review

Date: 2026-11-30. Scope: commit `d4c5700` (the F1, F2, F6, F8 and F9 fixes) plus a fresh pass over the repository. It also includes a live restart of the running app with the new start script.

Result: no critical or high findings. One new medium finding, now fixed. F4 is now confirmed by a reproduction. The rest are low.

### Verified in the running app

- `pm-app` was rebuilt and restarted with the board data kept (5 columns, 7 cards). `docker port pm-app` shows `127.0.0.1:8000` only. A request to the machine's LAN address is refused, while `http://localhost:8000` still works, so F1 is in effect.

### New findings

**N1 (Medium, fixed). `start.ps1` reported success when Docker failed**
- Where: `scripts/start.ps1`.
- Issue: Windows PowerShell 5.1 does not stop a script when a native command fails, even with `$ErrorActionPreference = "Stop"`. During the restart, `docker run` failed with "ports are not available" for `127.0.0.1:8000`, but the script still printed "Running at http://localhost:8000" while the app was down. `start.sh` is not affected, because `set -e` stops it.
- Fix: exit with `$LASTEXITCODE` after `docker build` and after `docker run`. Verified on a copy of the script pointed at a port held by another container: it now exits with code 125 and does not print the success line.

**N2 (Low). Restart can collide with the old container's port**
- Where: `scripts/start.ps1` (`docker rm -f` followed immediately by `docker run`).
- Issue: on the first restart after the binding change, Docker had not yet released port 8000 when the new container tried to bind it. Nothing was listening a moment later, and `docker start pm-app` brought the app up with no other change. Seen once; the root cause on the Docker Desktop side was not isolated.
- Action: none for now. With N1 fixed, the failure is visible; rerun the script or run `docker start pm-app`. Add a wait or retry only if it happens again.

**N3 (Low). A failed move's resync can show stale positions for another move still in flight**
- Where: `frontend/src/components/KanbanBoard.tsx`, `handleDragEnd`.
- Issue: when a move fails, the board is reloaded from the server. If a second move is still pending at that moment, the reload can arrive before the server applies it, so that card shows in its old column. Its later success does not update the screen. Needs a failed move overlapping another move; a page reload corrects it.
- Action: optional. Also reload the board after the last pending move settles.

**N4 (Low). Overlapping moves into the same column can be saved in a different order than shown**
- Where: `frontend/src/components/KanbanBoard.tsx`, `handleDragEnd`.
- Issue: each move's target position comes from the board on screen. If two moves into the same column reach the server out of order, the saved order within that column can differ from the screen until reload. Moves into different columns are unaffected (covered by the E2E test).
- Action: optional. Same fix as N3, or send moves one at a time.

### Updates to first-review findings

- F1, F2, F6, F9: confirmed fixed. F8: confirmed limited (chats are cleared on logout).
- F4 is now confirmed. 100 simultaneous `POST /api/cards` requests to one column on a throwaway container gave 98 successes and 2 errors (500), with `sqlite3.IntegrityError: UNIQUE constraint failed: cards.column_id, cards.position` in the logs. The board stayed consistent, because each failed insert rolled back. 20 simultaneous requests did not trigger it. It stays Low: a single user cannot produce this load through the UI.
- F3, F5, F7, F10-F18: unchanged and still open.

### Remaining work

- [x] N1: exit on Docker failure in `start.ps1`.
- [ ] N2: watch for recurrence.
- [ ] N3, N4: optional follow-up to the F2 drag fix.
- [ ] F3, F4, F5, F7, then the F10-F18 cleanup, as in the action plan above.

After each group, run the full suite with the `docker-tests` skill.
