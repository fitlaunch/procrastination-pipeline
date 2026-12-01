import { expect, test, type Page } from "@playwright/test";
import {
  columns,
  dragCard,
  fetchBoard,
  fetchBoards,
  findCardIdByTitle,
  registerUser,
  type ApiBoard,
} from "./helpers";

const addCard = async (page: Page, columnIndex: number, title: string, details = "") => {
  const column = columns(page).nth(columnIndex);
  await column.getByRole("button", { name: "Add a card" }).click();
  await column.getByLabel("Card title").fill(title);
  await column.getByLabel("Card details").fill(details);
  await column.getByRole("button", { name: "Add card" }).click();
  await expect(column.getByText(title)).toBeVisible();
  return column;
};

test.describe("boards", () => {
  test("creates, switches, renames, and deletes boards", async ({ page }) => {
    const { boardId } = await registerUser(page);

    await page.getByRole("button", { name: "New board" }).click();
    await page.getByLabel("New board name").fill("Website relaunch");
    await page.getByRole("button", { name: "Create board" }).click();
    await expect(page.getByLabel("Board name", { exact: true })).toHaveValue("Website relaunch");
    await expect(page.locator('[data-testid^="card-"]')).toHaveCount(0);

    await page.getByLabel("Board name", { exact: true }).fill("Website v2");
    await page.getByLabel("Board name", { exact: true }).press("Enter");
    await page.getByLabel("Board description").fill("New marketing site");
    await page.getByLabel("Board description").press("Enter");
    await expect(page.getByLabel("Board", { exact: true }).getByRole("option", { name: "Website v2" })).toHaveCount(1);

    await page.getByLabel("Board", { exact: true }).selectOption(boardId);
    await expect(page.getByText("Align roadmap themes")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Board", { exact: true })).toHaveValue(boardId);
    const boards = await fetchBoards(page);
    expect(boards.map((board) => board.name)).toEqual(["My first board", "Website v2"]);
    const websiteId = boards[1].id;
    expect((await fetchBoard(page, websiteId)).description).toBe("New marketing site");

    await page.getByLabel("Board", { exact: true }).selectOption(websiteId);
    await expect(page.getByLabel("Board name", { exact: true })).toHaveValue("Website v2");
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Delete board" }).click();

    await expect(page.getByLabel("Board name", { exact: true })).toHaveValue("My first board");
    await expect(page.getByLabel("Board", { exact: true }).getByRole("option")).toHaveCount(1);
    expect((await page.request.get(`/api/boards/${websiteId}`)).status()).toBe(404);
  });

  test("shows an empty state after the last board is deleted", async ({ page }) => {
    await registerUser(page, { seed: false });

    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Delete board" }).click();

    await expect(page.getByRole("heading", { name: "No boards yet" })).toBeVisible();
    await page.getByRole("button", { name: "Create your first board" }).click();
    await page.getByLabel("New board name").fill("Fresh start");
    await page.getByRole("button", { name: "Create board" }).click();
    await expect(page.getByLabel("Board name", { exact: true })).toHaveValue("Fresh start");
  });
});

test.describe("columns", () => {
  test("adds, renames, reorders, and deletes columns", async ({ page }) => {
    const { boardId } = await registerUser(page);
    const titles = () => columns(page).getByLabel("Column title");

    await page.getByRole("button", { name: "Add column" }).click();
    await page.getByLabel("New column title").fill("Blocked");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(columns(page)).toHaveCount(6);

    const blocked = columns(page).nth(5);
    await blocked.getByLabel("Column title").fill("On hold");
    await blocked.getByLabel("Column title").press("Enter");
    await blocked.getByRole("button", { name: "Column options for On hold" }).click();
    await blocked.getByRole("menuitem", { name: "Move left" }).click();
    await expect(titles().nth(4)).toHaveValue("On hold");

    const backlog = columns(page).first();
    await backlog.getByRole("button", { name: "Column options for Backlog" }).click();
    page.once("dialog", (dialog) => {
      expect(dialog.message()).toBe('Delete the column "Backlog" and its 2 cards?');
      void dialog.accept();
    });
    await backlog.getByRole("menuitem", { name: "Delete column" }).click();
    await expect(columns(page)).toHaveCount(5);
    await expect(page.getByText("Align roadmap themes")).toHaveCount(0);

    await page.reload();
    await expect(titles()).toHaveCount(5);
    const board = await fetchBoard(page, boardId);
    expect(board.columns.map((column) => column.title)).toEqual([
      "Discovery",
      "In Progress",
      "Review",
      "On hold",
      "Done",
    ]);
    for (let index = 0; index < 5; index += 1) {
      await expect(titles().nth(index)).toHaveValue(board.columns[index].title);
    }
  });

  test("renames a column and persists it", async ({ page }) => {
    await registerUser(page, { seed: false });
    const columnTitle = columns(page).first().getByLabel("Column title");

    await columnTitle.fill("Queued");
    await columnTitle.press("Tab");
    await expect(columnTitle).toHaveValue("Queued");

    await page.reload();
    await expect(columns(page).first().getByLabel("Column title")).toHaveValue("Queued");
  });
});

test.describe("cards", () => {
  test("adds a card with priority and due date that persists", async ({ page }) => {
    const { boardId } = await registerUser(page, { seed: false });
    const column = columns(page).first();

    await column.getByRole("button", { name: "Add a card" }).click();
    await column.getByLabel("Card title").fill("Plan launch party");
    await column.getByLabel("Card details").fill("Book the venue.");
    await column.getByLabel("Priority").selectOption("high");
    await column.getByLabel("Due date").fill("2001-02-03");
    await column.getByRole("button", { name: "Add card" }).click();

    const card = column.locator('[data-testid^="card-"]').first();
    await expect(card.getByText("high")).toBeVisible();
    await expect(card.getByText(/Overdue:/)).toBeVisible();
    await expect(page.getByLabel("Board summary")).toContainText("Overdue: 1");

    await page.reload();
    const board = await fetchBoard(page, boardId);
    const saved = board.cards[findCardIdByTitle(board, "Plan launch party")];
    expect(saved).toMatchObject({ priority: "high", dueDate: "2001-02-03", details: "Book the venue." });
    await expect(page.getByText("Plan launch party")).toBeVisible();
  });

  test("edits and deletes cards persistently", async ({ page }) => {
    const { boardId } = await registerUser(page, { seed: false });
    await addCard(page, 0, "Temporary card", "Temporary details");

    const cardId = findCardIdByTitle(await fetchBoard(page, boardId), "Temporary card");
    const card = page.getByTestId(`card-${cardId}`);
    await card.getByRole("button", { name: "Edit Temporary card" }).click();
    await card.getByLabel("Edit card title").fill("Updated persistent card");
    await card.getByLabel("Edit card details").fill("Updated details");
    await card.getByLabel("Priority").selectOption("low");
    await card.getByRole("button", { name: "Save changes" }).click();
    await expect(card.getByText("Updated persistent card")).toBeVisible();
    await expect(card.getByText("low")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Updated persistent card")).toBeVisible();
    await card.getByRole("button", { name: "Delete Updated persistent card" }).click();
    await expect(page.getByText("Updated persistent card")).toHaveCount(0);

    await page.reload();
    await expect(columns(page)).toHaveCount(5);
    await expect(page.getByText("Updated persistent card")).toHaveCount(0);
  });

  test("persists an added card across logout and login", async ({ page }) => {
    const { username } = await registerUser(page, { seed: false });
    await addCard(page, 0, "Survives logout");

    await page.getByRole("button", { name: "Log out" }).click();
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password").fill("e2e-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Survives logout", { exact: true })).toBeVisible();
  });

  test("filters cards by search text and priority", async ({ page }) => {
    const { boardId } = await registerUser(page);
    const board = await fetchBoard(page, boardId);
    const highId = findCardIdByTitle(board, "QA micro-interactions");
    await page.request.put(`/api/cards/${highId}`, {
      data: { title: "QA micro-interactions", details: "Verify states.", priority: "high", dueDate: null },
    });
    await page.reload();
    const cards = page.locator('[data-testid^="card-"]');
    await expect(cards).toHaveCount(8);

    await page.getByLabel("Search cards").fill("roadmap");
    await expect(cards).toHaveCount(1);
    await expect(page.getByText("Showing 1 of 8 cards")).toBeVisible();

    await page.getByLabel("Search cards").fill("");
    await page.getByLabel("Filter by priority").selectOption("high");
    await expect(cards).toHaveCount(1);
    await expect(page.getByTestId(`card-${highId}`)).toBeVisible();

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(cards).toHaveCount(8);
  });

  test("keeps card action buttons inside the card at a narrow viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await registerUser(page);

    const card = page.locator('[data-testid^="card-"]').first();
    await card.scrollIntoViewIfNeeded();
    const editButton = card.getByRole("button", { name: /^Edit / });
    const removeButton = card.getByRole("button", { name: /^Delete / });
    const editIcon = editButton.locator('[aria-hidden="true"]');
    const removeIcon = removeButton.locator('[aria-hidden="true"]');
    const cardBounds = await card.boundingBox();
    const editBounds = await editButton.boundingBox();
    const removeBounds = await removeButton.boundingBox();
    if (!cardBounds || !editBounds || !removeBounds) {
      throw new Error("Unable to resolve the card action button bounds.");
    }

    for (const [button, icon] of [
      [editButton, editIcon],
      [removeButton, removeIcon],
    ]) {
      await expect(button).toHaveCSS("border-top-color", "rgb(236, 173, 10)");
      await expect(icon).toHaveCSS("color", "rgb(32, 157, 215)");
    }
    await editButton.hover();
    await expect(editButton).toHaveCSS("border-top-color", "rgb(32, 157, 215)");
    await expect(editIcon).toHaveCSS("color", "rgb(236, 173, 10)");

    for (const bounds of [editBounds, removeBounds]) {
      expect(bounds.x).toBeGreaterThanOrEqual(cardBounds.x);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(cardBounds.x + cardBounds.width);
    }
  });
});

test.describe("drag and drop", () => {
  test("moves a card between columns with a matching preview", async ({ page }) => {
    const { boardId } = await registerUser(page);
    const board = await fetchBoard(page, boardId);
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

    await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(columnBox.x + columnBox.width / 2, columnBox.y + 120, { steps: 12 });
    const preview = page.getByTestId(`card-preview-${cardId}`);
    await expect(preview).toBeVisible();
    expect((await preview.boundingBox())?.width).toBe(cardBox.width);
    await page.mouse.up();
    await expect(targetColumn.getByTestId(`card-${cardId}`)).toBeVisible();

    await page.reload();
    await expect(page.getByTestId(`column-${targetColumnId}`).getByTestId(`card-${cardId}`)).toBeVisible();
  });

  for (const [cardTitle, targetColumnPosition] of [
    ["Align roadmap themes", 1],
    ["Refine status language", 1],
    ["Prototype analytics view", 0],
    ["Prototype analytics view", 3],
    ["QA micro-interactions", 4],
    ["Ship marketing page", 3],
  ] as const) {
    test(`moves ${cardTitle} into column ${targetColumnPosition}`, async ({ page }) => {
      const { boardId } = await registerUser(page);
      const board = await fetchBoard(page, boardId);
      const cardId = findCardIdByTitle(board, cardTitle);
      const targetColumn = board.columns[targetColumnPosition];

      await dragCard(page, boardId, cardId, targetColumn.id);

      await expect(page.getByTestId(`column-${targetColumn.id}`).getByTestId(`card-${cardId}`)).toBeVisible();
      await expect
        .poll(async () => (await fetchBoard(page, boardId)).columns[targetColumnPosition].cardIds)
        .toContain(cardId);
    });
  }

  const pickTwoMoves = (board: ApiBoard) => {
    const sources = board.columns.filter((column) => column.cardIds.length > 0);
    const targets = board.columns.filter(
      (column) => column.id !== sources[0].id && column.id !== sources[1].id
    );
    return [
      { cardId: sources[0].cardIds[0], sourceId: sources[0].id, targetId: targets[0].id },
      { cardId: sources[1].cardIds[0], sourceId: sources[1].id, targetId: targets[1].id },
    ];
  };

  test("keeps overlapping card moves in sync", async ({ page }) => {
    const { boardId } = await registerUser(page);
    const [first, second] = pickTwoMoves(await fetchBoard(page, boardId));

    let releaseFirstMove: () => void = () => undefined;
    const firstMoveHeld = new Promise<void>((resolve) => {
      releaseFirstMove = resolve;
    });
    await page.route(`**/api/cards/${first.cardId}/move`, async (route) => {
      await firstMoveHeld;
      await route.continue();
    });

    await dragCard(page, boardId, first.cardId, first.targetId);
    const secondMove = page.waitForResponse(`**/api/cards/${second.cardId}/move`);
    await dragCard(page, boardId, second.cardId, second.targetId);
    await secondMove;
    const firstMove = page.waitForResponse(`**/api/cards/${first.cardId}/move`);
    releaseFirstMove();
    await firstMove;

    await page.reload();
    for (const move of [first, second]) {
      await expect(page.getByTestId(`column-${move.targetId}`).getByTestId(`card-${move.cardId}`)).toBeVisible();
    }
  });

  test("restores a card and reports the error when a move fails", async ({ page }) => {
    const { boardId } = await registerUser(page);
    const [move] = pickTwoMoves(await fetchBoard(page, boardId));
    await page.route("**/api/cards/*/move", (route) =>
      route.fulfill({ status: 500, json: { detail: "Move failed." } })
    );

    await dragCard(page, boardId, move.cardId, move.targetId);

    await expect(page.getByRole("alert").filter({ hasText: "Move failed." })).toBeVisible();
    await expect(page.getByTestId(`column-${move.sourceId}`).getByTestId(`card-${move.cardId}`)).toBeVisible();
  });
});
