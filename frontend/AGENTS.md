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

- `src/app/page.tsx` renders `KanbanBoard`.
- `src/components/` contains the board, columns, cards, preview, and card form.
- `src/lib/kanban.ts` owns board types, seeded demo data, card movement, and ID generation.
- `src/app/globals.css` contains the shared color variables and base typography.
- `src/components/*.test.tsx` and `src/lib/*.test.ts` contain Vitest coverage.
- `tests/kanban.spec.ts` contains Playwright coverage.

## Current behavior

The demo login stores its flag in tab-scoped `sessionStorage`, so it survives reloads in the same tab but is not shared with a new tab. The board loads from the FastAPI API and persists column renames, card changes, and moves in SQLite. It has five fixed columns and supports drag and drop with dnd-kit.

## Conventions

- Use the existing `@/` path alias.
- Use the existing component and test patterns.
- Preserve the project color variables in `globals.css`. Use `--text-secondary` for supporting text; `--gray-text` is only for placeholders and icons.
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
