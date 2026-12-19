import { test, expect } from "@playwright/test";

test.describe("Home Page", () => {
  test("should load the home page", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/Stone|Home/);
    await expect(page.locator("h1")).toBeVisible();
  });

  test("should list the most recent Posts", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 3 }).getByRole("link", { name: "Testing at the seams" })
    ).toBeVisible();
  });

  test("lists the newest Posts in date order, with or without a hero", async ({ page }) => {
    await page.goto("/");

    // Only "Testing at the seams" has a photograph, so the other two used to drop out. The E2E
    // build is a preview, which also shows the Draft, the newest Post.
    const titles = page.getByRole("region", { name: "Recent notes" }).getByRole("heading", {
      level: 3,
    });
    await expect(titles).toHaveText([
      "An unpublished idea",
      "Testing at the seams",
      "Fixture protein oats",
    ]);

    const oats = page.getByRole("article").filter({ hasText: "Fixture protein oats" });
    await expect(oats.getByTestId("post-thumbnail")).toHaveCount(0);
    await expect(oats.getByTestId("post-standin")).toBeVisible();
  });

  test("shows each recent Post's hero above it", async ({ page }) => {
    await page.goto("/");

    const card = page.getByRole("article").filter({ hasText: "Testing at the seams" });
    await expect(card.getByRole("heading", { level: 3 })).toHaveText("Testing at the seams");
    const hero = card.getByTestId("post-thumbnail");
    await expect
      .poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
  });

  test("opens on a recent Post's photograph, with the name and one action", async ({ page }) => {
    await page.goto("/");

    const hero = page.getByTestId("home-hero");
    await expect
      .poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Stone C. Lasley");
    await expect(page.getByRole("link", { name: "Explore my work" })).toHaveAttribute(
      "href",
      "#explore"
    );
  });

  test("How this site was built sits beside Explore my work and opens the Post", async ({
    page,
  }) => {
    await page.goto("/");

    const explore = page.getByRole("link", { name: "Explore my work" });
    const story = page.getByRole("link", { name: "How this site was built" });
    await expect(story).toBeVisible();
    const [exploreBox, storyBox] = [await explore.boundingBox(), await story.boundingBox()];
    expect(storyBox!.x).toBeGreaterThan(exploreBox!.x);
    expect(Math.abs(storyBox!.y - exploreBox!.y)).toBeLessThan(exploreBox!.height);

    await story.click();

    await expect(page).toHaveURL(/\/ai-development\/how-this-site-was-built$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "How this fixture site was built" })
    ).toBeVisible();
  });

  test("Explore my work lands on the areas section, above Recent notes", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: "Explore my work" }).click();

    await expect(page).toHaveURL(/#explore$/);
    const section = page.locator("section#explore");
    await expect(
      section.getByRole("heading", { level: 2, name: "Explore my work" })
    ).toBeInViewport();
    const precedesRecent = await section.evaluate(
      (el) =>
        !!(
          el.compareDocumentPosition(document.getElementById("recent")!) &
          Node.DOCUMENT_POSITION_FOLLOWING
        )
    );
    expect(precedesRecent).toBe(true);
  });

  test("shows a block for each Content Area with public Posts, and drops the rest", async ({
    page,
  }) => {
    await page.goto("/");

    const blocks = page.getByTestId("explore-area");
    // Training holds only Private Posts in the fixtures, so it has no block.
    await expect(blocks).toHaveCount(3);
    expect(
      await blocks.evaluateAll((els) => els.map((el) => el.getAttribute("data-area")))
    ).toEqual(["ai-development", "watches", "recipes"]);
  });

  test("each block links to its area and lists its newest Posts, newest first", async ({
    page,
  }) => {
    await page.goto("/");

    const watches = page.locator('[data-testid="explore-area"][data-area="watches"]');
    await expect(watches.getByRole("heading", { level: 3 }).getByRole("link")).toHaveAttribute(
      "href",
      "/watches"
    );
    await expect(watches.getByText("Notes on mechanical watches")).toBeVisible();
    await expect(watches.getByRole("link", { name: /^All Watches/ })).toHaveAttribute(
      "href",
      "/watches"
    );

    // Newest first, and at most three of the four public Watches.
    const titles = await watches.getByRole("listitem").locator("a > span").allInnerTexts();
    expect(titles.map((t) => t.trim())).toEqual([
      "Patek Philippe Nautilus 5711",
      "Rolex Submariner Date 126610LN",
      "Rolex Submariner Date 16610",
    ]);
  });

  test("the areas section doesn't scroll the page sideways on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/#explore");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("swapping in the visit's photograph doesn't shift the layout", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const shift = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let total = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) {
              total += entry.value;
            }
          }).observe({ type: "layout-shift", buffered: true });
          setTimeout(() => resolve(total), 500);
        })
    );
    expect(shift).toBeLessThan(0.05);
  });

  test("every image on the page loads", async ({ page }) => {
    await page.goto("/");

    for (const image of await page.locator("main img").all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
        .toBe(true);
    }
  });

  for (const [name, path] of [
    ["Recipes", "/recipes"],
    ["Watches", "/watches"],
    ["AI & Development", "/ai-development"],
    ["Training", "/training"],
  ]) {
    test(`should navigate to ${name}`, async ({ page }) => {
      await page.goto("/");

      await page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("link", { name })
        .click();

      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    });
  }
});

test.describe("Header", () => {
  test("holds the wordmark, the Content Areas and search, and nothing else", async ({ page }) => {
    await page.goto("/");
    const header = page.getByRole("banner");

    const names = await header.getByRole("link").allInnerTexts();
    expect(names.map((n) => n.trim()).filter(Boolean)).toEqual([
      "Stone C. Lasley",
      "Recipes",
      "Watches",
      "AI & Development",
      "Training",
      // The shortcut's label depends on the platform; the next test pins it.
      expect.stringMatching(/^(⌘K|Ctrl K)$/),
    ]);
    await expect(header.getByRole("radiogroup", { name: "Theme" })).toHaveCount(0);
  });

  // What Chrome on Windows and Safari on macOS report. The label is chosen before first paint (lib/platform.ts), so
  // it's right with every script bundle blocked: nothing swaps it after hydration.
  for (const { os, hints, label } of [
    {
      os: "Windows",
      hints: { userAgentData: { platform: "Windows" }, platform: "Win32" },
      label: "Ctrl K",
    },
    { os: "macOS", hints: { userAgentData: null, platform: "MacIntel" }, label: "⌘K" },
  ]) {
    test(`${os} sees ${label} on the search button, before hydration`, async ({ page }) => {
      await page.addInitScript((reported) => {
        for (const [key, value] of Object.entries(reported)) {
          Object.defineProperty(navigator, key, { get: () => value });
        }
      }, hints);
      // Script bundles only: Turbopack serves CSS from the same folder.
      await page.route(
        (url) => url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js"),
        (route) => route.abort()
      );
      await page.goto("/");

      const search = page.getByRole("banner").getByRole("link", { name: "Search" });
      await expect(search).not.toHaveAttribute("data-ready");
      await expect(search).toHaveText(label, { useInnerText: true });
    });
  }

  test("on a phone, every Content Area is reachable from the header", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const name of ["Recipes", "Watches", "AI & Development", "Training"]) {
      await expect(nav.getByRole("link", { name })).toBeVisible();
    }
  });

  test("the footer keeps the social links and the theme choice", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");

    await expect(footer.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    await expect(footer.getByRole("link", { name: /GitHub/i })).toBeVisible();
  });
});
