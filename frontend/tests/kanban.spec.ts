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

const dragCard = async (page: Page, cardId: string, targetColumnId: string) => {
  const board = await fetchBoard(page);
  const targetColumn = board.columns.find((column) => column.id === targetColumnId);
  if (!targetColumn) {
    throw new Error(`Unable to find target column ${targetColumnId}.`);
  }
  const card = page.getByTestId(`card-${cardId}`);
  const targetColumnElement = page.getByTestId(`column-${targetColumn.id}`);
  const dropTarget = targetColumn.cardIds[0]
    ? page.getByTestId(`card-${targetColumn.cardIds[0]}`)
    : targetColumnElement;
  await card.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  const dropTargetBox = await dropTarget.boundingBox();
  if (!cardBox || !dropTargetBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    dropTargetBox.x + dropTargetBox.width / 2,
    dropTargetBox.y + dropTargetBox.height / 2,
    { steps: 12 }
  );
  await page.mouse.up();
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
  await dragCard(page, cardId, targetColumn.id);
  await expect(
    page.getByTestId(`column-${targetColumn.id}`).getByTestId(`card-${cardId}`)
  ).toBeVisible();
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

test("supports chat-only responses without changing the board", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  const before = await fetchBoard(page);
  const chatRequests: { prompt: string; history: unknown[] }[] = [];

  await page.route("**/api/chat", async (route) => {
    chatRequests.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        response: "Your next focus is reviewing the roadmap.",
        board: null,
        boardUpdated: false,
      },
    });
  });

  const prompt = page.getByLabel("Message the AI assistant");
  await prompt.fill("What should I focus on?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Your next focus is reviewing the roadmap.")).toBeVisible();

  await prompt.fill("Anything else?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Your next focus is reviewing the roadmap.")).toHaveCount(2);
  expect(chatRequests).toEqual([
    { prompt: "What should I focus on?", history: [] },
    {
      prompt: "Anything else?",
      history: [
        { role: "user", content: "What should I focus on?" },
        { role: "assistant", content: "Your next focus is reviewing the roadmap." },
      ],
    },
  ]);
  expect(await fetchBoard(page)).toEqual(before);
});

test("starts and restores chats from the recent chat list", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  let responseNumber = 0;
  await page.route("**/api/chat", async (route) => {
    responseNumber += 1;
    await route.fulfill({
      json: {
        response: `Answer ${responseNumber}.`,
        board: null,
        boardUpdated: false,
      },
    });
  });

  const prompt = page.getByLabel("Message the AI assistant");
  await prompt.fill("First saved conversation");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Answer 1.")).toBeVisible();

  await page.getByRole("button", { name: "Start a new chat" }).click();
  await expect(page.getByText("Answer 1.")).toHaveCount(0);
  await prompt.fill("Second saved conversation");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Answer 2.")).toBeVisible();

  const recentChats = page.getByRole("navigation", { name: "Recent chats" });
  await recentChats.getByRole("button", { name: "First saved conversation" }).click();
  await expect(page.getByText("Answer 1.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  const restoredChats = page.getByRole("navigation", { name: "Recent chats" });
  await restoredChats.getByRole("button", { name: "Second saved conversation" }).click();
  await expect(page.getByText("Answer 2.")).toBeVisible();
  await restoredChats.getByRole("button", { name: "First saved conversation" }).click();
  await expect(page.getByText("Answer 1.")).toBeVisible();
});

test("sizes the chat beside the board on laptops and below it on smaller screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await signIn(page);

  const board = page.getByRole("region", { name: "Kanban board" });
  const chat = page.getByRole("complementary", { name: "AI chat" });
  const boardBox = await board.boundingBox();
  const chatBox = await chat.boundingBox();
  const columnBox = await page.locator('[data-testid^="column-"]').first().boundingBox();
  if (!boardBox || !chatBox || !columnBox) {
    throw new Error("Unable to resolve responsive layout bounds.");
  }
  expect(Math.abs(boardBox.y - chatBox.y)).toBeLessThan(4);
  expect(chatBox.x).toBeGreaterThan(boardBox.x + boardBox.width);
  expect(chatBox.width).toBeGreaterThan(columnBox.width * 1.8);

  await page.setViewportSize({ width: 1100, height: 900 });
  const narrowBoardBox = await board.boundingBox();
  const narrowChatBox = await chat.boundingBox();
  if (!narrowBoardBox || !narrowChatBox) {
    throw new Error("Unable to resolve stacked responsive layout bounds.");
  }
  expect(narrowChatBox.y).toBeGreaterThan(narrowBoardBox.y + narrowBoardBox.height);
});

test("refreshes the board after AI creates, edits, renames, and moves cards", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  const updatedBoard = structuredClone(await fetchBoard(page));
  const sourceColumn = updatedBoard.columns[0];
  const renamedColumn = updatedBoard.columns[1];
  const targetColumn = updatedBoard.columns[2];
  const editedCardId = sourceColumn.cardIds.shift();
  if (!editedCardId) {
    throw new Error("The source column has no card to update.");
  }
  updatedBoard.cards[editedCardId].title = "AI updated roadmap card";
  updatedBoard.cards[editedCardId].details = "Updated by the AI assistant.";
  targetColumn.cardIds.push(editedCardId);
  renamedColumn.title = "AI Research";

  const createdCardId = `ai-created-${Date.now()}`;
  updatedBoard.cards[createdCardId] = {
    id: createdCardId,
    title: "AI created card",
    details: "Created by the AI assistant.",
  };
  sourceColumn.cardIds.unshift(createdCardId);

  let chatCompleted = false;
  await page.route("**/api/chat", async (route) => {
    chatCompleted = true;
    await route.fulfill({
      json: {
        response: "I created, updated, renamed, and moved cards.",
        board: updatedBoard,
        boardUpdated: true,
      },
    });
  });
  await page.route("**/api/board", async (route) => {
    if (chatCompleted) {
      await route.fulfill({ json: updatedBoard });
      return;
    }
    await route.continue();
  });

  await page.getByLabel("Message the AI assistant").fill("Update my board");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByText("AI updated roadmap card")).toBeVisible();
  await expect(page.getByText("AI created card")).toBeVisible();
  await expect(
    page.getByTestId(`column-${renamedColumn.id}`).getByLabel("Column title")
  ).toHaveValue("AI Research");
  await expect(
    page.getByTestId(`column-${targetColumn.id}`).getByTestId(`card-${editedCardId}`)
  ).toBeVisible();
  await expect(
    page.getByText("I created, updated, renamed, and moved cards.")
  ).toBeVisible();
});

test("shows AI chat request errors", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.route("**/api/chat", async (route) => {
    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ detail: "OpenRouter is unavailable." }),
    });
  });

  await page.getByLabel("Message the AI assistant").fill("Please help");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(
    page.getByRole("complementary", { name: "AI chat" }).getByRole("alert")
  ).toHaveText("OpenRouter is unavailable.");
  await expect(page.getByLabel("Message the AI assistant")).toHaveValue(
    "Please help"
  );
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

const pickTwoMoves = (board: ApiBoard) => {
  const sources = board.columns.filter((column) => column.cardIds.length > 0);
  if (sources.length < 2) {
    throw new Error("Need cards in at least two columns.");
  }
  const targets = board.columns.filter(
    (column) => column.id !== sources[0].id && column.id !== sources[1].id
  );
  return [
    { cardId: sources[0].cardIds[0], sourceId: sources[0].id, targetId: targets[0].id },
    { cardId: sources[1].cardIds[0], sourceId: sources[1].id, targetId: targets[1].id },
  ];
};

test("keeps overlapping card moves in sync", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const [first, second] = pickTwoMoves(await fetchBoard(page));

  let releaseFirstMove: () => void = () => undefined;
  const firstMoveHeld = new Promise<void>((resolve) => {
    releaseFirstMove = resolve;
  });
  await page.route(`**/api/cards/${first.cardId}/move`, async (route) => {
    await firstMoveHeld;
    await route.continue();
  });

  await dragCard(page, first.cardId, first.targetId);
  const secondMove = page.waitForResponse(`**/api/cards/${second.cardId}/move`);
  await dragCard(page, second.cardId, second.targetId);
  await secondMove;
  const firstMove = page.waitForResponse(`**/api/cards/${first.cardId}/move`);
  releaseFirstMove();
  await firstMove;

  for (const move of [first, second]) {
    await expect(
      page.getByTestId(`column-${move.targetId}`).getByTestId(`card-${move.cardId}`)
    ).toBeVisible();
  }
  await page.reload();
  for (const move of [first, second]) {
    await expect(
      page.getByTestId(`column-${move.targetId}`).getByTestId(`card-${move.cardId}`)
    ).toBeVisible();
  }
});

test("restores a card and reports the error when a move fails", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const [move] = pickTwoMoves(await fetchBoard(page));
  await page.route("**/api/cards/*/move", (route) =>
    route.fulfill({ status: 500, json: { detail: "Move failed." } })
  );

  await dragCard(page, move.cardId, move.targetId);

  await expect(page.getByRole("alert").filter({ hasText: "Move failed." })).toBeVisible();
  await expect(
    page.getByTestId(`column-${move.sourceId}`).getByTestId(`card-${move.cardId}`)
  ).toBeVisible();
});
