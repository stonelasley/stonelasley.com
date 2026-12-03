import { execFileSync } from "node:child_process";
import { test, expect, type Page } from "@playwright/test";
import { adminToken, apiUrl, clientAlex, repoRoot } from "../stack";
import { eventsNamed, readDataLayer } from "./datalayer";

// Specs start with consent already declined (playwright.config.ts), so the card stays out of the way.
// Events reach the dataLayer whatever the consent; GTM applies consent when it sends them on.

function issueCode() {
  return execFileSync("dotnet", ["run", "--project", "api/src/Cli", "--", "issue", clientAlex], {
    cwd: repoRoot,
    env: { ...process.env, SL_API_URL: apiUrl, SL_ADMIN_TOKEN: adminToken },
    encoding: "utf8",
  }).trim();
}

async function unlock(page: Page, code: string) {
  await page.goto("/access");
  await page.getByLabel("Access Code").fill(code);
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("status")).toContainText("Unlocked for");
}

test.describe("Post events", () => {
  test("a public Post pushes post_view with audience public", async ({ page }) => {
    await page.goto("/ai-development/testing-at-the-seams");
    await expect
      .poll(() => eventsNamed(page, "post_view"))
      .toEqual([
        expect.objectContaining({
          area: "ai-development",
          slug: "testing-at-the-seams",
          post_title: "Testing at the seams",
          audience: "public",
        }),
      ]);
  });

  test("scrolling to the end pushes each threshold once, then post_read", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    await page.goto("/ai-development/testing-at-the-seams");
    await page.locator('[data-read-percent="100"]').scrollIntoViewIfNeeded();
    await expect.poll(() => eventsNamed(page, "post_read")).toHaveLength(1);

    const percents = (await eventsNamed(page, "post_read_progress")).map((e) => e.percent);
    expect([...percents].sort((a, b) => Number(a) - Number(b))).toEqual([25, 50, 75, 100]);
  });

  test("client-side navigation fires a post_view per Post", async ({ page }) => {
    await page.goto("/watches");
    await page.locator('a[href="/watches/rolex"]').first().click();
    await expect(page).toHaveURL(/\/watches\/rolex$/);
    await page.goBack();
    await page.locator('a[href="/watches/rolex-submariner-date-16610"]').first().click();
    await expect(page).toHaveURL(/rolex-submariner-date-16610$/);

    await expect
      .poll(async () => (await eventsNamed(page, "post_view")).map((e) => e.slug))
      .toEqual(["rolex", "rolex-submariner-date-16610"]);
  });

  test("a Private Post pushes audience private and no Client identifiers", async ({ page }) => {
    const code = issueCode();
    await unlock(page, code);
    await page.goto("/training/fixture-alex-plan");

    await expect
      .poll(() => eventsNamed(page, "post_view"))
      .toEqual([expect.objectContaining({ slug: "fixture-alex-plan", audience: "private" })]);
    const serialized = JSON.stringify(await readDataLayer(page));
    expect(serialized).not.toContain(clientAlex);
    expect(serialized).not.toContain(code);
  });
});

test.describe("Outbound clicks", () => {
  test("a footer social link pushes outbound_click from social_nav", async ({ page, context }) => {
    await context.route(/github\.com/, (route) => route.abort());
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Social media links" })
      .getByRole("link", { name: /GitHub/ })
      .click();

    await expect
      .poll(() => eventsNamed(page, "outbound_click"))
      .toEqual([
        expect.objectContaining({ link_domain: "github.com", location: "social_nav" }),
      ]);
  });
});
