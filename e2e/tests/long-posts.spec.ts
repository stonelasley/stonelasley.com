import { test, expect } from "@playwright/test";

// Seeded from fixtures/content: "A long fixture Post" has five H2s, "Testing at the seams" has one.
const long = "/ai-development/a-long-fixture-post";
const short = "/ai-development/testing-at-the-seams";

test.describe("long Posts", () => {
  test("H2s and H3s have an id and a link to it", async ({ page }) => {
    await page.goto(long);

    const heading = page.getByRole("heading", { level: 2, name: "Core ideas" });
    await expect(heading).toHaveAttribute("id", "core-ideas");
    await expect(heading.getByRole("link", { name: "Link to this section" })).toHaveAttribute(
      "href",
      "#core-ideas"
    );
    await expect(page.getByRole("heading", { level: 3, name: "First steps" })).toHaveAttribute(
      "id",
      "first-steps"
    );
    // A repeated heading gets a suffix, so ids stay unique.
    await expect(page.locator("h2#details")).toHaveCount(1);
    await expect(page.locator("h2#details-2")).toHaveCount(1);
  });

  test("a heading's anchor shows on hover and keyboard focus", async ({ page }) => {
    await page.goto(long);

    const heading = page.getByRole("heading", { level: 2, name: "Core ideas" });
    const anchor = heading.getByRole("link", { name: "Link to this section" });
    await expect(anchor).toHaveCSS("opacity", "0");
    await heading.hover();
    await expect(anchor).toHaveCSS("opacity", "1");
    await page.mouse.move(0, 0);
    await anchor.focus();
    await expect(anchor).toHaveCSS("opacity", "1");
  });

  test("a Post with four or more sections lists them beside the body, and the links jump", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(long);

    const contents = page.getByRole("navigation", { name: "Contents" });
    await expect(contents.getByRole("link")).toHaveCount(5);
    await expect(contents.getByRole("link", { name: "More details" })).toBeVisible();

    await contents.getByRole("link", { name: "Core ideas" }).click();
    await expect(page).toHaveURL(/#core-ideas$/);
    await expect(page.locator("#core-ideas")).toBeInViewport();
  });

  test("on a narrow screen the contents is a collapsed disclosure above the body", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(long);

    const details = page.locator("details").filter({ hasText: "Contents" });
    await expect(details).not.toHaveAttribute("open", "");
    await details.getByText("Contents", { exact: true }).click();
    await details.getByRole("link", { name: "More details" }).click();
    await expect(page).toHaveURL(/#more-details$/);
    await expect(page.locator("#more-details")).toBeInViewport();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a Post with fewer than four sections has no contents", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(short);

    await expect(page.getByRole("heading", { level: 2, name: "Why seams" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Contents" })).toHaveCount(0);
    await expect(page.locator("details").filter({ hasText: "Contents" })).toHaveCount(0);
  });

  test("back to top appears past the first screen and returns to the top", async ({ page }) => {
    await page.goto(long);

    const button = page.getByRole("button", { name: "Back to top" });
    await expect(button).toBeHidden();

    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 2));
    await expect(button).toBeVisible();

    await button.click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(button).toBeHidden();
  });
});
