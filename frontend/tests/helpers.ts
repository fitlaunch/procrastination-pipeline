import { expect, type Page } from "@playwright/test";

export type ApiCard = {
  id: string;
  title: string;
  details: string;
  priority: "low" | "medium" | "high";
  dueDate: string | null;
};

export type ApiBoard = {
  id: string;
  name: string;
  description: string;
  columns: { id: string; title: string; cardIds: string[] }[];
  cards: Record<string, ApiCard>;
};

export const PASSWORD = "e2e-password";

const SAMPLE_CARDS: [number, string, string][] = [
  [0, "Align roadmap themes", "Draft quarterly themes with impact statements and metrics."],
  [0, "Gather customer signals", "Review support tags, sales notes, and churn feedback."],
  [1, "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."],
  [2, "Refine status language", "Standardize column labels and tone across the board."],
  [2, "Design card layout", "Add hierarchy and spacing for scanning dense lists."],
  [3, "QA micro-interactions", "Verify hover, focus, and loading states."],
  [4, "Ship marketing page", "Final copy approved and asset pack delivered."],
  [4, "Close onboarding sprint", "Document release notes and share internally."],
];

let userCounter = 0;

export const uniqueUsername = () =>
  `e2e-${Date.now().toString(36)}-${(userCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const columns = (page: Page) => page.locator('[data-testid^="column-"]');

export const fetchBoards = async (page: Page) => {
  const response = await page.request.get("/api/boards");
  await expect(response).toBeOK();
  return (await response.json()) as { id: string; name: string }[];
};

export const fetchBoard = async (page: Page, boardId: string) => {
  const response = await page.request.get(`/api/boards/${boardId}`);
  await expect(response).toBeOK();
  return (await response.json()) as ApiBoard;
};

export const seedCards = async (page: Page, boardId: string) => {
  const board = await fetchBoard(page, boardId);
  for (const [columnIndex, title, details] of SAMPLE_CARDS) {
    const response = await page.request.post("/api/cards", {
      data: { columnId: board.columns[columnIndex].id, title, details },
    });
    await expect(response).toBeOK();
  }
};

// Registers a fresh account through the API (the session cookie is shared with
// the page), so every test works on its own isolated boards.
export const registerUser = async (page: Page, { seed = true } = {}) => {
  const username = uniqueUsername();
  const response = await page.request.post("/api/auth/register", {
    data: { username, password: PASSWORD, displayName: "E2E Tester" },
  });
  await expect(response).toBeOK();
  const [board] = await fetchBoards(page);
  if (seed) {
    await seedCards(page, board.id);
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(columns(page)).toHaveCount(5);
  return { username, boardId: board.id };
};

export const signInWithForm = async (page: Page, username: string, password: string) => {
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
};

export const findCardIdByTitle = (board: ApiBoard, title: string) => {
  const card = Object.values(board.cards).find((item) => item.title === title);
  if (!card) {
    throw new Error(`Unable to find card "${title}" in the board.`);
  }
  return card.id;
};

export const dragCard = async (page: Page, boardId: string, cardId: string, targetColumnId: string) => {
  const board = await fetchBoard(page, boardId);
  const targetColumn = board.columns.find((column) => column.id === targetColumnId);
  if (!targetColumn) {
    throw new Error(`Unable to find target column ${targetColumnId}.`);
  }
  const card = page.getByTestId(`card-${cardId}`);
  const dropTarget = targetColumn.cardIds[0]
    ? page.getByTestId(`card-${targetColumn.cardIds[0]}`)
    : page.getByTestId(`column-${targetColumn.id}`);
  await card.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const dropTargetBox = await dropTarget.boundingBox();
  if (!cardBox || !dropTargetBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    dropTargetBox.x + dropTargetBox.width / 2,
    dropTargetBox.y + dropTargetBox.height / 2,
    { steps: 12 }
  );
  await page.mouse.up();
};
