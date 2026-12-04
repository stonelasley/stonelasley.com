import { test, expect, type Page } from "@playwright/test";
import { readDataLayer } from "./datalayer";

const card = (page: Page) => page.getByRole("dialog", { name: "Privacy choices" });
const openChoices = (page: Page) => page.getByRole("button", { name: "Privacy choices" }).click();

test.describe("Privacy choices", () => {
  test("no prompt on a first visit", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('script[src*="gtm.js"]')).toHaveCount(1);
    await expect(card(page)).toBeHidden();
  });

  test("opens from the footer with Analytics on", async ({ page }) => {
    await page.goto("/");
    await openChoices(page);

    await expect(card(page)).toContainText("Google Analytics counts visits here.");
    await expect(card(page).getByRole("switch", { name: "Analytics" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await expect(card(page).getByRole("switch", { name: "Ads" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  test("opting out sticks and applies before gtm.js on the next page", async ({ page }) => {
    await page.goto("/");
    await openChoices(page);
    await card(page).getByRole("switch", { name: "Analytics" }).click();
    await card(page).getByRole("button", { name: "Save" }).click();
    await expect(card(page)).toBeHidden();

    await page.reload();
    const entries = await readDataLayer(page);
    const update = entries.findIndex((e) => Array.isArray(e) && e[1] === "update");
    const start = entries.findIndex((e) => (e as { event?: string }).event === "gtm.js");
    expect(entries[update]).toEqual([
      "consent",
      "update",
      expect.objectContaining({ analytics_storage: "denied" }),
    ]);
    expect(start).toBeGreaterThan(update);
    await openChoices(page);
    await expect(card(page).getByRole("switch", { name: "Analytics" })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  test("is usable in dark mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await openChoices(page);
    await expect(card(page).getByRole("button", { name: "Save" })).toBeVisible();
  });
});
