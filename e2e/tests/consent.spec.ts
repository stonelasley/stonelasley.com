import { test, expect, type Page } from "@playwright/test";
import { readDataLayer } from "./datalayer";

const card = (page: Page) => page.getByRole("dialog", { name: "Privacy choices" });

test.describe("Consent card", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("appears on a first visit", async ({ page }) => {
    await page.goto("/");
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText("Okay to count your visit in Google Analytics?");
  });

  test("stays hidden after a choice, which applies before gtm.js", async ({ page }) => {
    await page.goto("/");
    await card(page).getByRole("button", { name: "Allow" }).click();
    await expect(card(page)).toBeHidden();

    await page.reload();
    await expect(page.locator('script[src*="gtm.js"]')).toHaveCount(1);
    await expect(card(page)).toBeHidden();
    const entries = await readDataLayer(page);
    const update = entries.findIndex((e) => Array.isArray(e) && e[1] === "update");
    const start = entries.findIndex((e) => (e as { event?: string }).event === "gtm.js");
    expect(update).toBeGreaterThan(0);
    expect(start).toBeGreaterThan(update);
  });

  test("Privacy choices reopens it with the stored choice", async ({ page }) => {
    await page.goto("/");
    await card(page).getByRole("button", { name: "Allow" }).click();

    await page.getByRole("button", { name: "Privacy choices" }).click();
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole("switch", { name: "Analytics" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(card(page).getByRole("switch", { name: "Ads" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  test("is usable in dark mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(card(page).getByRole("button", { name: "Allow" })).toBeVisible();
    await expect(card(page).getByRole("button", { name: "Decline" })).toBeVisible();
  });
});
