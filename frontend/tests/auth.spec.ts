import { expect, test } from "@playwright/test";
import {
  PASSWORD,
  columns,
  fetchBoards,
  registerUser,
  signInWithForm,
  uniqueUsername,
} from "./helpers";

test("requires valid credentials and signs in the demo user", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Incorrect username or password.");
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toHaveCount(0);

  await signInWithForm(page, "user", "password");
  await expect(page.getByText("Signed in as Demo User")).toBeVisible();
  await expect(columns(page)).toHaveCount(5);
});

test("blocks the API without a session", async ({ request }) => {
  expect((await request.get("/api/boards")).status()).toBe(401);
  expect((await request.get("/api/auth/me")).status()).toBe(401);
});

test("registers through the form and keeps the session across reloads and tabs", async ({ page }) => {
  const username = uniqueUsername();
  await page.goto("/");
  await page.getByRole("button", { name: "Register a new account" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Display name").fill("Robin Tester");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("Signed in as Robin Tester")).toBeVisible();
  await expect(page.getByLabel("Board name", { exact: true })).toHaveValue("My first board");
  await expect(columns(page)).toHaveCount(5);

  await page.reload();
  await expect(page.getByText("Signed in as Robin Tester")).toBeVisible();

  const secondTab = await page.context().newPage();
  await secondTab.goto("/");
  await expect(secondTab.getByText("Signed in as Robin Tester")).toBeVisible();
  await secondTab.close();
});

test("rejects a username that is already taken", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Register a new account" }).click();
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("main").getByRole("alert")).toHaveText("That username is already taken.");
});

test("logs out and requires signing in again", async ({ page }) => {
  const { username } = await registerUser(page, { seed: false });

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect((await page.request.get("/api/boards")).status()).toBe(401);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signInWithForm(page, username, PASSWORD);
});

test("users only see their own boards", async ({ browser }) => {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();

  const { boardId } = await registerUser(first);
  await registerUser(second, { seed: false });

  expect((await second.request.get(`/api/boards/${boardId}`)).status()).toBe(404);
  expect((await fetchBoards(second)).map((board) => board.id)).not.toContain(boardId);
  await expect(second.getByText("Align roadmap themes")).toHaveCount(0);
  await expect(first.getByText("Align roadmap themes")).toBeVisible();

  await firstContext.close();
  await secondContext.close();
});

test("changes the password from account settings", async ({ page }) => {
  const { username } = await registerUser(page, { seed: false });

  await page.getByRole("button", { name: "Account" }).click();
  const passwordSection = page.getByRole("region", { name: "Password" });
  await passwordSection.getByLabel("Current password").fill("not-my-password");
  await passwordSection.getByLabel("New password").fill("a-new-password");
  await passwordSection.getByRole("button", { name: "Change password" }).click();
  await expect(passwordSection.getByRole("alert")).toHaveText("Current password is incorrect.");

  await passwordSection.getByLabel("Current password").fill(PASSWORD);
  await passwordSection.getByRole("button", { name: "Change password" }).click();
  await expect(passwordSection.getByRole("status")).toContainText("Password changed.");

  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Incorrect username or password.");
  await signInWithForm(page, username, "a-new-password");
});

test("updates the display name", async ({ page }) => {
  await registerUser(page, { seed: false });

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByLabel("Display name").fill("Sam Renamed");
  await page.getByRole("button", { name: "Save profile" }).click();

  await expect(page.getByText("Signed in as Sam Renamed")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Signed in as Sam Renamed")).toBeVisible();
});

test("deletes the account after confirmation", async ({ page }) => {
  const { username } = await registerUser(page, { seed: false });

  await page.getByRole("button", { name: "Account" }).click();
  const deleteSection = page.getByRole("region", { name: "Delete account" });
  await deleteSection.getByLabel("Confirm with your password").fill(PASSWORD);
  page.once("dialog", (dialog) => void dialog.accept());
  await deleteSection.getByRole("button", { name: "Delete account" }).click();

  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Incorrect username or password.");
});
