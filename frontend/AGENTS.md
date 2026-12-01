# Frontend

This directory contains the existing Next.js 16 frontend for the Project Management MVP.

## Stack

- Next.js App Router
- React 19
- TypeScript
- Tailwind CSS 4
- dnd-kit for drag and drop
- lucide-react for icons
- Vitest and Testing Library for unit/component tests
- Playwright for browser tests

## Existing structure

- `src/app/page.tsx` renders `AuthGate`.
- `src/components/` contains the auth screens, workspace shell, account settings, board, columns, cards, card form, and chat sidebar.
- `src/lib/kanban.ts` owns board types, card movement, filtering, and board stats; `src/test/fixtures.ts` holds test data.
- `src/app/globals.css` contains the shared color variables and base typography.
- `src/components/*.test.tsx` and `src/lib/*.test.ts` contain Vitest coverage.
- `tests/*.spec.ts` contains Playwright coverage; `tests/helpers.ts` registers a fresh user per test.

## Current behavior

`AuthGate` checks the session with `GET /api/auth/me` and shows `AuthScreen` (sign in or register) or `Workspace`. `Workspace` holds the header (board picker, new board, theme toggle, account, log out), remembers the last board in `localStorage`, and renders `KanbanBoard` or `AccountSettings`. `KanbanBoard` loads one board and persists every change through `src/lib/api.ts`; columns can be added, renamed, reordered, and deleted, and cards carry a priority and optional due date. AI chat history is kept per board in `localStorage` and cleared on logout.

The theme lives in `src/lib/theme.ts` (`useTheme`, `setTheme`). `src/lib/themeBoot.ts` holds the inline script that sets `data-theme` on `<html>` before first paint; it must stay free of React imports because the server layout uses it.

## Conventions

- Use the existing `@/` path alias.
- Use the existing component and test patterns.
- Use the theme variables in `globals.css` (`--text-primary`, `--surface-strong`, `--danger-*`, and so on) so both day and night themes work; never hard-code light colors like `bg-white`. Use `--text-secondary` for supporting text; `--gray-text` is only for placeholders and icons.
- Use the `.field` class from `globals.css` for text inputs and textareas.
- Import icons from `lucide-react`, mark them `aria-hidden="true"`, and keep a text label or `aria-label` on every control.
- Prefer existing types and helpers over duplicate board logic.
- Persist board changes through the helpers in `src/lib/api.ts`.

## Commands

```bash
npm install
npm run dev
npm run test:unit
npm run test:e2e
npm run build
npm run lint
```
