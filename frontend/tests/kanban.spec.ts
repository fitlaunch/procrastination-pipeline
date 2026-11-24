import { expect, test, type Page } from "@playwright/test";

type ApiBoard = {
  columns: { id: string; title: string; cardIds: string[] }[];
  cards: Record<string, { id: string; title: string; details: string }>;
};

const fetchBoard = async (page: Page) => {
  const response = await page.request.get("/api/board");
  await expect(response).toBeOK();
  return (await response.json()) as ApiBoard;
};

const findCardIdByTitle = (board: ApiBoard, title: string) => {
  const card = Object.entries(board.cards).find(([, item]) => item.title === title);
  if (!card) {
    throw new Error(`Unable to find card "${title}" in the board.`);
  }
  return card[0];
};

const dragCardToColumn = async (
  page: Page,
  cardTitle: string,
  targetColumnPosition: number
) => {
  const board = await fetchBoard(page);
  const cardId = findCardIdByTitle(board, cardTitle);
  const targetColumn = board.columns[targetColumnPosition];
  if (!targetColumn) {
    throw new Error(`Unable to find target column at position ${targetColumnPosition}.`);
  }
  const card = page.getByTestId(`card-${cardId}`);
  const targetColumnElement = page.getByTestId(`column-${targetColumn.id}`);
  await card.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumnElement.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width * 0.9,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + 10,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumnElement.getByTestId(`card-${cardId}`)).toBeVisible();
};

const signIn = async (page: Page) => {
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
};

test("requires valid credentials to access the board", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByLabel("Username").fill("wrong");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("Incorrect username or password.", { exact: true })
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toHaveCount(0);

  await signIn(page);
});

test("persists sign-in after reload and logs out", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("requires a separate sign-in in a new tab", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();

  const newTab = await page.context().newPage();
  await newTab.goto("/");
  await expect(newTab.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await newTab.close();
});

test("loads the kanban board", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("adds a card to a column", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await expect(firstColumn.getByText("Playwright card")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Playwright card")).toBeVisible();
});

test("keeps card action buttons inside the card at a narrow viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await signIn(page);

  const card = page.locator('[data-testid^="card-"]').first();
  await card.scrollIntoViewIfNeeded();
  const editButton = card.getByRole("button", { name: /^Edit / });
  const removeButton = card.getByRole("button", { name: /^Delete / });
  const editDot = editButton.locator('[aria-hidden="true"]');
  const removeDot = removeButton.locator('[aria-hidden="true"]');
  const cardBounds = await card.boundingBox();
  const editBounds = await editButton.boundingBox();
  const removeBounds = await removeButton.boundingBox();

  if (!cardBounds || !editBounds || !removeBounds) {
    throw new Error("Unable to resolve the card action button bounds.");
  }

  for (const [button, dot] of [
    [editButton, editDot],
    [removeButton, removeDot],
  ]) {
    await expect(button).toHaveCSS("border-top-color", "rgb(236, 173, 10)");
    await expect(dot).toHaveCSS("background-color", "rgb(32, 157, 215)");
  }

  await editButton.hover();
  await expect(editButton).toHaveCSS("border-top-color", "rgb(32, 157, 215)");
  await expect(editDot).toHaveCSS("background-color", "rgb(236, 173, 10)");

  expect(editBounds.x).toBeGreaterThanOrEqual(cardBounds.x);
  expect(editBounds.x + editBounds.width).toBeLessThanOrEqual(
    cardBounds.x + cardBounds.width
  );
  expect(removeBounds.x).toBeGreaterThanOrEqual(cardBounds.x);
  expect(removeBounds.x + removeBounds.width).toBeLessThanOrEqual(
    cardBounds.x + cardBounds.width
  );
});

test("persists an added card across logout and login", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  const title = `Logout persistence ${Date.now()}`;
  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill(title);
  await firstColumn.getByPlaceholder("Details").fill("Added before logging out.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await expect(firstColumn.getByText(title)).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(page);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test("renames a column and persists it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  const firstColumn = page.locator('[data-testid^="column-"]').first();
  const columnTitle = firstColumn.getByLabel("Column title");
  await columnTitle.fill("Queued");
  await columnTitle.press("Tab");
  await expect(columnTitle).toHaveValue("Queued");

  await page.reload();
  await expect(
    page.locator('[data-testid^="column-"]').first().getByLabel("Column title")
  ).toHaveValue("Queued");
});

test("edits and deletes cards persistently", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Temporary card");
  await firstColumn.getByPlaceholder("Details").fill("Temporary details");
  await firstColumn.getByRole("button", { name: /add card/i }).click();

  const cardId = findCardIdByTitle(await fetchBoard(page), "Temporary card");
  const card = page.getByTestId(`card-${cardId}`);
  await card.getByRole("button", { name: "Edit Temporary card" }).click();
  await page.getByLabel("Edit card title").fill("Updated persistent card");
  await page.getByLabel("Edit card details").fill("Updated details");
  await card.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Updated persistent card")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Updated persistent card")).toBeVisible();
  await card.getByRole("button", { name: "Delete Updated persistent card" }).click();
  await expect(page.getByText("Updated persistent card")).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("Updated persistent card")).toHaveCount(0);
});

test("moves a card between columns", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const board = await fetchBoard(page);
  const cardId = findCardIdByTitle(board, "Align roadmap themes");
  const targetColumnId = board.columns[3].id;
  const card = page.getByTestId(`card-${cardId}`);
  const targetColumn = page.getByTestId(`column-${targetColumnId}`);
  await card.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  const preview = page.getByTestId(`card-preview-${cardId}`);
  await expect(preview).toBeVisible();
  const previewBox = await preview.boundingBox();
  expect(previewBox?.width).toBe(cardBox.width);
  await page.mouse.up();
  await expect(targetColumn.getByTestId(`card-${cardId}`)).toBeVisible();

  await page.reload();
  await expect(
    page.getByTestId(`column-${targetColumnId}`).getByTestId(`card-${cardId}`)
  ).toBeVisible();
});

for (const [cardTitle, targetColumnPosition] of [
  ["Align roadmap themes", 1],
  ["Refine status language", 1],
  ["Prototype analytics view", 0],
  ["Prototype analytics view", 3],
  ["QA micro-interactions", 1],
  ["Refine status language", 3],
  ["Ship marketing page", 3],
  ["QA micro-interactions", 4],
]) {
  test(`moves ${cardTitle} into column ${targetColumnPosition}`, async ({ page }) => {
    await page.goto("/");
    await signIn(page);
    await dragCardToColumn(page, cardTitle, targetColumnPosition);
  });
}
