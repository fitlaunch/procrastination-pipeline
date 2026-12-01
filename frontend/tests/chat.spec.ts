import { expect, test } from "@playwright/test";
import { fetchBoard, registerUser } from "./helpers";

const chatRoute = "**/api/boards/*/chat";

test("supports chat-only responses without changing the board", async ({ page }) => {
  const { boardId } = await registerUser(page);
  const before = await fetchBoard(page, boardId);
  const chatRequests: { url: string; body: unknown }[] = [];
  await page.route(chatRoute, async (route) => {
    chatRequests.push({ url: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    await route.fulfill({
      json: { response: "Your next focus is reviewing the roadmap.", board: null, boardUpdated: false },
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
    { url: `/api/boards/${boardId}/chat`, body: { prompt: "What should I focus on?", history: [] } },
    {
      url: `/api/boards/${boardId}/chat`,
      body: {
        prompt: "Anything else?",
        history: [
          { role: "user", content: "What should I focus on?" },
          { role: "assistant", content: "Your next focus is reviewing the roadmap." },
        ],
      },
    },
  ]);
  expect(await fetchBoard(page, boardId)).toEqual(before);
});

test("keeps recent chats per board and restores them after reload", async ({ page }) => {
  await registerUser(page);
  let responseNumber = 0;
  await page.route(chatRoute, async (route) => {
    responseNumber += 1;
    await route.fulfill({ json: { response: `Answer ${responseNumber}.`, board: null, boardUpdated: false } });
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
  const restoredChats = page.getByRole("navigation", { name: "Recent chats" });
  await restoredChats.getByRole("button", { name: "Second saved conversation" }).click();
  await expect(page.getByText("Answer 2.")).toBeVisible();

  await page.getByRole("button", { name: "New board" }).click();
  await page.getByLabel("New board name").fill("Other board");
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByLabel("Board name", { exact: true })).toHaveValue("Other board");
  await expect(page.getByRole("navigation", { name: "Recent chats" })).toHaveCount(0);
});

test("sizes the chat beside the board on laptops and below it on smaller screens", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await registerUser(page);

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
  const clippedTitles = await page
    .getByLabel("Column title")
    .evaluateAll((inputs) =>
      inputs
        .filter((input) => input.scrollWidth > input.clientWidth)
        .map((input) => (input as HTMLInputElement).value)
    );
  expect(clippedTitles).toEqual([]);

  await page.setViewportSize({ width: 1100, height: 900 });
  const narrowBoardBox = await board.boundingBox();
  const narrowChatBox = await chat.boundingBox();
  if (!narrowBoardBox || !narrowChatBox) {
    throw new Error("Unable to resolve stacked responsive layout bounds.");
  }
  expect(narrowChatBox.y).toBeGreaterThan(narrowBoardBox.y + narrowBoardBox.height);
});

test("refreshes the board after AI changes it", async ({ page }) => {
  const { boardId } = await registerUser(page);
  const updatedBoard = structuredClone(await fetchBoard(page, boardId));
  const sourceColumn = updatedBoard.columns[0];
  const renamedColumn = updatedBoard.columns[1];
  const targetColumn = updatedBoard.columns[2];
  const editedCardId = sourceColumn.cardIds.shift()!;
  updatedBoard.cards[editedCardId] = {
    ...updatedBoard.cards[editedCardId],
    title: "AI updated roadmap card",
    priority: "high",
  };
  targetColumn.cardIds.push(editedCardId);
  renamedColumn.title = "AI Research";
  const createdCardId = `ai-created-${Date.now()}`;
  updatedBoard.cards[createdCardId] = {
    id: createdCardId,
    title: "AI created card",
    details: "Created by the AI assistant.",
    priority: "low",
    dueDate: null,
  };
  sourceColumn.cardIds.unshift(createdCardId);

  let chatCompleted = false;
  await page.route(chatRoute, async (route) => {
    chatCompleted = true;
    await route.fulfill({
      json: { response: "I created, updated, renamed, and moved cards.", board: updatedBoard, boardUpdated: true },
    });
  });
  await page.route(`**/api/boards/${boardId}`, async (route) => {
    if (chatCompleted && route.request().method() === "GET") {
      await route.fulfill({ json: updatedBoard });
      return;
    }
    await route.continue();
  });

  await page.getByLabel("Message the AI assistant").fill("Update my board");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByText("AI updated roadmap card")).toBeVisible();
  await expect(page.getByText("AI created card")).toBeVisible();
  await expect(page.getByTestId(`column-${renamedColumn.id}`).getByLabel("Column title")).toHaveValue("AI Research");
  await expect(page.getByTestId(`column-${targetColumn.id}`).getByTestId(`card-${editedCardId}`)).toBeVisible();
  await expect(page.getByText("I created, updated, renamed, and moved cards.")).toBeVisible();
});

test("shows AI chat request errors", async ({ page }) => {
  await registerUser(page, { seed: false });
  await page.route(chatRoute, async (route) => {
    await route.fulfill({ status: 502, json: { detail: "OpenRouter is unavailable." } });
  });

  await page.getByLabel("Message the AI assistant").fill("Please help");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByRole("complementary", { name: "AI chat" }).getByRole("alert")).toHaveText(
    "OpenRouter is unavailable."
  );
  await expect(page.getByLabel("Message the AI assistant")).toHaveValue("Please help");
});
