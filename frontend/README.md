# Kanban Studio frontend

Run the app with the Docker start scripts described in the root README. The frontend calls the backend through relative `/api` paths, so `npm run dev` on its own cannot load the board.

## Tests

```bash
npm run test:unit
npm run test:coverage
PLAYWRIGHT_BASE_URL=http://localhost:8000 npm run test:e2e
```

Point `PLAYWRIGHT_BASE_URL` at a throwaway app container, not one holding real data: each E2E test registers its own account and creates boards and cards.
