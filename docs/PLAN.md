# Project Management MVP Plan

This plan tracks the implementation in incremental, tested phases. Parts 1–12 are complete. On 2026-12-01 all suites passed: backend pytest (43, 98% line coverage), frontend Vitest (64, 90% line coverage), ESLint, TypeScript, the static build, Playwright E2E against the Docker app (36), and live OpenRouter checks (2+2 and an AI priority/due-date edit).

## Confirmed MVP decisions

- A new board starts with the existing five demo columns and sample cards.
- Demo sign-in persists on reload within a tab; new tabs require sign-in.
- The MVP supports one hardcoded user (`user` / `password`) and one board per user.
- The app runs locally in Docker.
- The backend uses FastAPI, SQLite, and OpenRouter.

## Part 1: Plan

- [x] Review repository instructions and existing frontend.
- [x] Replace this outline with a detailed implementation checklist.
- [x] Create `frontend/AGENTS.md` describing the existing frontend.
- [x] Define tests and success criteria for every implementation phase.
- [x] Obtain user approval before implementation begins.

Success criteria:
- This document covers each planned phase and a clear validation target.
- Frontend-specific instructions describe the current architecture, commands, and conventions.
- The user has explicitly approved the plan.

## Part 2: Scaffolding

- [x] Add root Docker configuration for the combined application.
- [x] Initialize the FastAPI backend using `uv`.
- [x] Add a minimal health or status API route.
- [x] Add the simplest static HTML response at `/`.
- [x] Add a start script and stop script for Windows, macOS, and Linux.
- [x] Add scripts to build and run the complete Docker container locally.
- [x] Document required environment variables and basic run commands.

Tests:
- [x] Add a backend test for the status API.
- [x] Add a backend test or HTTP check for `/`.
- [x] Build the Docker image.
- [x] Start and stop the container on the current platform.
- [x] Confirm the hello-world page is reachable and the API responds.

Success criteria:
- One command starts the Docker app locally.
- `/` serves static HTML.
- A backend API call succeeds.
- Platform scripts follow their documented usage and stop processes cleanly.

## Part 3: Add in Frontend

- [x] Configure Next.js for static export.
- [x] Build the existing demo Kanban into static output.
- [x] Have FastAPI serve the generated static site at `/`.
- [x] Preserve the demo board's five columns and seeded cards.
- [x] Keep the existing drag, rename, add, delete, and visual behavior intact.

Tests:
- [x] Retain and expand Vitest component tests.
- [x] Retain and expand Playwright tests for loading, adding, renaming, deleting, and moving cards.
- [x] Build the static Next.js output.
- [x] Test the Docker-served frontend rather than only `next dev`.

Success criteria:
- `/` displays the demo Kanban in Docker.
- Unit and browser tests pass.
- Static assets load without Next.js server-only dependencies.

## Part 4: Add fake user sign-in

- [x] Add a login screen for the hardcoded `user` / `password` credentials.
- [x] Show the login screen until the user signs in.
- [x] Persist demo authentication in tab-scoped storage across reloads.
- [x] Add logout behavior that clears persisted authentication.
- [x] Keep sign-in client-side and independent of external identity providers.

Tests:
- [x] Unit test valid credentials, invalid credentials, persistence, and logout.
- [x] E2E test invalid credentials, same-tab reload persistence, logout, protected access, and new-tab sign-in.

Success criteria:
- Correct credentials show the Kanban.
- Incorrect credentials stay on login and show an error.
- Reload keeps the user signed in.
- A new tab requires its own sign-in.
- Logout requires login again.

## Part 5: Database modeling

- [x] Define the users, boards, columns, and cards schema.
- [x] Define stable IDs and card/column ordering.
- [x] Account for future multiple users while implementing one board for the MVP.
- [x] Save the proposed schema as JSON in `docs/`.
- [x] Document SQLite behavior, initialization, and migration approach.
- [x] Present the schema for explicit user approval.

Tests:
- [x] Validate the JSON schema document and its expected table/column structure.
- [x] Test database initialization and foreign-key relationships in Part 6.

Success criteria:
- The schema is minimal and supports the MVP and future multiple users.
- The database approach is documented.
- The user approves the proposed schema before backend implementation.

## Part 6: Backend

- [x] Create the SQLite database automatically when absent.
- [x] Seed a new user's board with the five existing demo columns and sample cards.
- [x] Add API routes to read and change boards, columns, and cards.
- [x] Scope board changes to the signed-in MVP user.
- [x] Use clear status codes and minimal validation for invalid requests.

Tests:
- [x] Backend unit tests for database creation and seeding.
- [x] Tests for board read/update behavior.
- [x] Tests for card create, edit, delete, and move behavior.
- [x] Tests for column rename behavior and fixed-column count.
- [x] Tests for not-found and invalid-input cases.

Success criteria:
- The database creates itself from a clean local state.
- Board mutations persist correctly.
- The API has thorough passing unit tests.

## Part 7: Frontend + Backend

- [x] Replace frontend-only Kanban state with API reads and mutations.
- [x] Persist column renames, card create/edit/delete, and moves.
- [x] Keep the visible board in sync after successful mutations.
- [x] Show loading and request errors to the user.
- [x] Preserve the existing UI and user experience.
- [x] Keep Edit/Remove controls inside cards with gold outlines, blue icons (blue dots before Part 11), and accent hover/press states.

Tests:
- [x] Frontend unit tests for API-backed loading and mutation states.
- [x] Backend integration tests for frontend request shapes.
- [x] E2E tests for reload persistence and cross-action persistence.
- [x] E2E tests for rename, add/edit/delete, drag, and logout flows.
- [x] E2E test for action-button containment and accent colors at a narrow viewport.

Success criteria:
- Reload shows the persisted board.
- Mutations remain consistent after refresh.
- Frontend and backend tests pass in Docker.

## Part 8: AI connectivity

- [x] Add server configuration for `OPENROUTER_API_KEY`.
- [x] Use `openai/gpt-oss-120b`.
- [x] Use the hardcoded OpenRouter base URL `https://openrouter.ai/api/v1` for now.
- [x] Bound each OpenRouter request with an overall timeout and explicit error.
- [x] Add `POST /api/chat` as the minimal backend OpenRouter connectivity route.
- [x] Add safe handling for missing configuration and upstream failures.
- [x] Do not mock or substitute responses before sending a request to OpenRouter.

Tests:
- [x] Unit tests for prompt and upstream response handling, with HTTP mocked only at the OpenRouter boundary.
- [x] Run a live `2+2` connectivity test through `POST /api/chat` when credentials are available (manual check; not in the automated suite).

Success criteria:
- [x] The backend returns a known correct result for the live `2+2` test.
- [x] Configuration failures are explicit and testable.

## Part 9: AI board operations

- [x] Send the current Kanban JSON with each user's question.
- [x] Include conversation history in the AI request.
- [x] Request Structured Outputs containing a response and optional board updates.
- [x] Validate structured AI output before applying it.
- [x] Apply supported create, edit, rename, and move operations through the backend.
- [x] Instruct the AI to map visible card and column titles to board IDs and emit operations for requested changes.
- [x] Preserve unique card ordering when applying AI moves into occupied columns.

Tests:
- [x] Unit tests for prompt context and structured response parsing.
- [x] Tests for one-card and multi-card create/edit/move operations.
- [x] Tests for invalid or partial AI operations.
- [x] Tests proving no board change occurs for a chat-only response.
- [x] Live or mocked integration tests for tool-free chat and board updates.
- [x] Live OpenRouter test moving a seeded card into an occupied column (manual check; not in the automated suite).

Success criteria:
- [x] The AI returns the required structured shape.
- [x] Valid board updates are persisted and reflected in API reads.
- [x] Invalid updates do not corrupt the board.

## Part 10: AI chat sidebar

- [x] Add a responsive chat sidebar to the existing layout.
- [x] Display user and assistant messages.
- [x] Submit questions to the backend with conversation history.
- [x] Show loading and error states.
- [x] Refresh the Kanban when a valid structured board update is returned.
- [x] Allow starting a new chat and switching among the 20 most recent browser-saved chats.
- [x] Show the AI panel beside the five status columns on laptop-width screens (1280px and up, fixed at 360px wide since Part 11), and stack it below on smaller screens.
- [x] Keep chat behavior consistent with the local MVP and color scheme.

Tests:
- [x] Component tests for message rendering and submission states.
- [x] Component and E2E coverage for new chats, recent chat selection, persistence, and history limit.
- [x] E2E coverage for laptop and narrow-screen layout.
- [x] E2E tests for chat-only responses.
- [x] E2E tests for AI-driven card creation, editing, renaming, and moves.
- [x] E2E test for error handling.

Success criteria:
- [x] The sidebar is usable without breaking the board layout.
- [x] Chat responses render reliably.
- [x] AI board updates automatically refresh the visible Kanban.
- [x] Full unit, integration, and browser suites pass.

## Part 11: UI polish (icons and readability)

- [x] Add `lucide-react` icons to sign-in, header, columns, cards, the new-card form, chat, loading states, and errors. Icons are decorative (`aria-hidden`); accessible names are unchanged.
- [x] Add `--text-secondary: #556070` for body copy (about 6:1 on white). `#888888` measures about 3.5:1 and is now limited to placeholders and icons.
- [x] Replace tiny, widely tracked uppercase labels with sentence-case text at 12px or larger.
- [x] Add a shared `.field` input style in `globals.css` with a visible focus ring, plus a global `:focus-visible` outline.
- [x] Replace the decorative header (tagline box, column pills, background glows) with a compact bar: logo, title, card count, and Log out.
- [x] Show Edit/Remove as icon-only buttons at `lg` and up, where five columns plus chat leave cards narrow; keep text labels on smaller screens.
- [x] Show a pencil on column-title hover; Enter saves a rename.
- [x] Give chat messages role avatars, a send icon, and spinners for sending and thinking.

Tests:
- [x] Update the narrow-viewport E2E test to check action icon `color` instead of the old dot `background-color`.
- [x] Keep the chat beside the board from 1280px (the existing layout E2E test enforces it).
- [x] Run all suites and review screenshots at 1400px and 390px.

Success criteria:
- [x] Body text meets WCAG AA contrast.
- [x] Card titles and column names fit without truncation at 1400px with the chat beside the board.
- [x] All existing tests pass with no selector changes beyond the icon color check.

## Part 12: Accounts, multiple boards, richer cards, and day/night themes

- [x] Real accounts: register, sign in, and log out with salted scrypt password hashes and an HttpOnly session cookie (`pm_session`); the backend resolves the user on every route and scopes all board, column, and card queries to them.
- [x] Account settings: display name, password change (signs out other sessions), theme preference, and account deletion confirmed by password.
- [x] Multiple boards per user: create, switch (last board remembered), rename, describe, and delete; new accounts start with an empty "My first board".
- [x] Columns can be added, renamed, moved left or right, and deleted (with their cards); a board keeps at least one column.
- [x] Cards carry a priority (low, medium, high) and optional due date; overdue cards are highlighted unless they are in the last column.
- [x] Board toolbar with card, done, high-priority, and overdue counts, plus search and priority filters.
- [x] Day and night color themes plus "match system", applied before first paint, toggled from the header or chosen in account settings, and saved to the account.
- [x] AI chat is per board, can set priority and due dates and delete cards, and keeps chat history per board.
- [x] Migration `002` upgrades existing databases in place, keeping existing boards and cards.

Tests:
- [x] Backend tests split by area (`test_auth`, `test_boards`, `test_ai`, `test_database`), including cross-user isolation, session revocation, and upgrading a version-1 database.
- [x] Vitest coverage for every component and library module, including theme switching and the API client.
- [x] Playwright suites (`auth`, `boards`, `chat`, `theme`) where each test registers its own user, covering registration, account changes, isolation between users, board and column management, filters, drag and drop, chat, and theme persistence across devices.
- [x] Layout E2E check that column titles are not clipped at 1400px with the chat beside the board.

Success criteria:
- [x] A user can only see and change their own data.
- [x] The chosen theme survives reloads and follows the account to another browser.
- [x] Existing data in `pm-data` survives the upgrade.
- [x] All suites pass.
