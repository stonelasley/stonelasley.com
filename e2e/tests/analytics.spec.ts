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
      .toEqual([expect.objectContaining({ link_domain: "github.com", location: "social_nav" })]);
  });
});

test.describe("Search events", () => {
  const palette = (page: Page) => page.getByRole("dialog", { name: "Search" });
  const input = (page: Page) => palette(page).getByRole("combobox", { name: "Search Posts" });

  async function openPalette(page: Page) {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Search" })).toHaveAttribute("data-ready", "true");
    await page.keyboard.press("/");
    await expect(input(page)).toBeFocused();
  }

  test("a settled query pushes one search, not one per keystroke", async ({ page }) => {
    await openPalette(page);
    await input(page).pressSequentially("16610", { delay: 30 });
    await expect(
      palette(page).getByRole("option", { name: /^Rolex Submariner Date 16610/ })
    ).toBeVisible();

    await expect
      .poll(() => eventsNamed(page, "search"))
      .toEqual([
        expect.objectContaining({ search_term: "16610", area_filter: "all", result_count: 1 }),
      ]);
  });

  test("zero results also pushes search_no_results", async ({ page }) => {
    await page.route("**/api/search?*", (route) =>
      route.fulfill({ json: { query: "zzzzqqq", area: null, results: [], counts: {} } })
    );
    await openPalette(page);
    await input(page).fill("zzzzqqq");

    await expect
      .poll(() => eventsNamed(page, "search_no_results"))
      .toEqual([expect.objectContaining({ search_term: "zzzzqqq" })]);
    expect(await eventsNamed(page, "search")).toEqual([
      expect.objectContaining({ search_term: "zzzzqqq", result_count: 0 }),
    ]);
  });

  test("choosing a hit pushes search_result_click with its position", async ({ page }) => {
    await openPalette(page);
    await input(page).fill("16610");
    await palette(page)
      .getByRole("option", { name: /^Rolex Submariner Date 16610/ })
      .click();
    await expect(page).toHaveURL(/rolex-submariner-date-16610$/);

    expect(await eventsNamed(page, "search_result_click")).toEqual([
      expect.objectContaining({
        search_term: "16610",
        area: "watches",
        slug: "rolex-submariner-date-16610",
        position: 1,
      }),
    ]);
  });
});

test.describe("Other events", () => {
  test("printing a Recipe pushes recipe_print", async ({ page }) => {
    await page.addInitScript(() => {
      window.print = () => {};
    });
    await page.goto("/recipes/fixture-protein-oats");
    await page.getByRole("button", { name: "Print recipe" }).click();

    expect(await eventsNamed(page, "recipe_print")).toEqual([
      { event: "recipe_print", slug: "fixture-protein-oats", post_title: "Fixture protein oats" },
    ]);
  });

  test("filtering Watches pushes watch_filter with the result count", async ({ page }) => {
    await page.goto("/watches");
    await page.getByLabel("Make").selectOption("Rolex");

    await expect
      .poll(() => eventsNamed(page, "watch_filter"))
      .toEqual([
        expect.objectContaining({ filter_type: "make", filter_value: "Rolex", result_count: 3 }),
      ]);
  });

  test("choosing a theme pushes theme_change", async ({ page }) => {
    await page.goto("/");
    await page
      .getByRole("radiogroup", { name: "Theme" })
      .getByRole("radio", { name: "Dark" })
      .click();

    expect(await eventsNamed(page, "theme_change")).toEqual([
      { event: "theme_change", theme: "dark" },
    ]);
  });

  test("a failed unlock pushes access_unlock failure", async ({ page }) => {
    await page.goto("/access");
    await page.getByLabel("Access Code").fill("NOT-A-CODE");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByText("That code didn't work.")).toBeVisible();

    await expect
      .poll(() => eventsNamed(page, "access_unlock"))
      .toEqual([{ event: "access_unlock", result: "failure" }]);
  });

  test("a successful unlock pushes success and nothing identifying", async ({ page }) => {
    const code = issueCode();
    await unlock(page, code);

    await expect
      .poll(() => eventsNamed(page, "access_unlock"))
      .toEqual([{ event: "access_unlock", result: "success" }]);
    const serialized = JSON.stringify(await readDataLayer(page));
    expect(serialized).not.toContain("Alex Example");
    expect(serialized).not.toContain(clientAlex);
    expect(serialized).not.toContain(code);
  });
});
