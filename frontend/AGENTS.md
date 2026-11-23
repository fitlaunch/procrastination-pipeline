# Frontend

This directory contains the existing Next.js 16 frontend for the Project Management MVP.

## Stack

- Next.js App Router
- React 19
- TypeScript
- Tailwind CSS 4
- dnd-kit for drag and drop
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

The board is fully client-side and starts with `initialData` in `src/lib/kanban.ts`. It has five fixed columns. Column names are editable, cards can be added and removed, and cards can be reordered or moved between columns with dnd-kit.

## Conventions

- Use the existing `@/` path alias.
- Use the existing component and test patterns.
- Preserve the project color variables in `globals.css`.
- Prefer existing types and helpers over duplicate board logic.
- Keep mutations client-side until Part 7; do not introduce backend code from an implementation phase before that phase.

## Commands

```bash
npm install
npm run dev
npm run test:unit
npm run test:e2e
npm run build
npm run lint
```
