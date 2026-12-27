import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

// Counted from the repo, so a new ADR the page leaves out fails here.
const adrs = fs
  .readdirSync(path.join(__dirname, "../../docs/adr"))
  .filter((file) => /^\d{4}-.+\.md$/.test(file));

test.describe("/lab", () => {
  test("shows the request paths, box by box", async ({ page }) => {
    await page.goto("/lab");

    await expect(
      page.getByRole("heading", { level: 1, name: "How this site is built" })
    ).toBeVisible();
    const architecture = page.getByRole("region", { name: "Architecture" });
    await expect(architecture.getByRole("figure")).toHaveCount(2);
    for (const box of [
      "Your browser",
      "Next.js 16 site",
      ".NET 10 API",
      "Data proxy",
      "D1",
      "Vectorize",
      "R2",
      "Workers AI",
      "Content repo",
      "sl ingest",
    ]) {
      await expect(architecture.getByText(box, { exact: true }).first()).toBeVisible();
    }
  });

  test("lists every ADR in docs/adr, each linking to its file on GitHub", async ({ page }) => {
    await page.goto("/lab");

    const log = page.getByRole("region", { name: "Decision log" });
    await expect(log.getByRole("listitem")).toHaveCount(adrs.length);
    for (const file of adrs) {
      const href = `https://github.com/stonelasley/stonelasley.com/blob/master/docs/adr/${file}`;
      await expect(log.locator(`a[href="${href}"]`)).toBeVisible();
    }
  });

  // E2E builds set LAB_DELIVERY=off, so the suite never depends on GitHub, and this is the state it sees.
  test("says the delivery numbers are unavailable, and shows none, when the build didn't fetch them", async ({
    page,
  }) => {
    await page.goto("/lab");

    const delivery = page.getByRole("region", { name: "Delivery" });
    await expect(
      delivery.getByText(/Delivery numbers are unavailable for this build/)
    ).toBeVisible();
    await expect(delivery.getByText("PRs merged")).toHaveCount(0);
    await expect(delivery.getByText("Smoke-test the deployed site")).toBeVisible();
  });

  test("is linked from the footer, not the main nav", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: /built/ })
    ).toHaveCount(0);
    await page
      .getByRole("contentinfo")
      .getByRole("link", { name: "How this site is built" })
      .click();
    await expect(page).toHaveURL(/\/lab$/);
  });

  test("has a canonical URL and is in the sitemap", async ({ page, request }) => {
    await page.goto("/lab");

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://stonelasley.com/lab"
    );
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("<loc>https://stonelasley.com/lab</loc>");
  });
});
