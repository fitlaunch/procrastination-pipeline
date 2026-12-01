import { expect, test } from "@playwright/test";
import { registerUser } from "./helpers";

const html = (page: import("@playwright/test").Page) => page.locator("html");

test("toggles day and night colors from the sign-in screen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(247, 248, 251)");

  await page.getByRole("button", { name: "Switch to night mode" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(11, 19, 34)");

  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to day mode" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
});

test("follows the device setting by default", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});

test("saves the theme to the account and restores it on another device", async ({ page, browser }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const { username } = await registerUser(page);

  await page.getByRole("button", { name: "Switch to night mode" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  const card = page.locator('[data-testid^="card-"]').first();
  await expect(card).toHaveCSS("background-color", "rgb(20, 30, 49)");
  await expect
    .poll(async () => (await (await page.request.get("/api/auth/me")).json()).theme)
    .toBe("dark");

  const otherDevice = await browser.newContext({ colorScheme: "light" });
  const otherPage = await otherDevice.newPage();
  await otherPage.goto("/");
  await otherPage.getByLabel("Username").fill(username);
  await otherPage.getByLabel("Password").fill("e2e-password");
  await otherPage.getByRole("button", { name: "Sign in" }).click();
  await expect(html(otherPage)).toHaveAttribute("data-theme", "dark");
  await otherDevice.close();
});

test("chooses day, night, or system colors in account settings", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await registerUser(page, { seed: false });
  await page.getByRole("button", { name: "Account" }).click();
  const appearance = page.getByRole("region", { name: "Appearance" });

  await expect(appearance.getByRole("radio", { name: /Match system/ })).toBeChecked();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");

  await appearance.getByRole("radio", { name: /Day/ }).check();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("region", { name: "Appearance" }).getByRole("radio", { name: /Match system/ }).check();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});
