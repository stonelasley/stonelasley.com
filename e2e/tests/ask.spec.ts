import { test, expect, type Page } from "@playwright/test";

// Ask (#30) on the API's fake model (Ask__Fake), which answers "<first source's title> covers this [1]." Retrieval is
// real: hybrid search over the fixture Posts.
const palette = (page: Page) => page.getByRole("dialog", { name: "Search" });
const input = (page: Page) => palette(page).getByRole("combobox", { name: "Search Posts" });
const askRow = (page: Page) => palette(page).getByRole("option", { name: /^Ask: / });
const answer = (page: Page) => palette(page).getByTestId("answer");

async function openPalette(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Search" })).toHaveAttribute(
    "data-ready",
    "true"
  );
  await page.keyboard.press("Control+k");
}

test.describe("Ask", () => {
  test("is one ↑ above the top result, answers politely, and Enter opens its source", async ({
    page,
  }) => {
    await openPalette(page);
    // Both words are only in the 16610's title, so it's the first source.
    await input(page).fill("Submariner 16610");
    await expect(askRow(page)).toHaveText(/^Ask: Submariner 16610/);
    await expect(
      palette(page).getByRole("option", { name: /^Rolex Submariner Date 16610/ })
    ).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("ArrowUp");
    await expect(askRow(page)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");

    await expect(answer(page)).toHaveAttribute("aria-live", "polite");
    await expect(answer(page)).toHaveText("Rolex Submariner Date 16610 covers this [1].");
    const source = palette(page)
      .getByRole("group", { name: "Sources" })
      .getByRole("option", { name: /Rolex Submariner Date 16610/ });
    await expect(source).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/watches\/rolex-submariner-date-16610$/);
    await expect(palette(page)).toBeHidden();
  });

  test("an answer's [1] links to the Post it cites", async ({ page }) => {
    await openPalette(page);
    await input(page).fill("Submariner 16610");
    await askRow(page).click();

    await answer(page).getByRole("link", { name: "Source 1: Rolex Submariner Date 16610" }).click();

    await expect(page).toHaveURL(/\/watches\/rolex-submariner-date-16610$/);
  });

  test("a question nothing on the site answers is refused, with no sources", async ({ page }) => {
    await openPalette(page);
    await input(page).fill("xylophone zeppelin quasar");
    await askRow(page).click();

    await expect(answer(page)).toHaveText("I couldn't find that on this site.");
    await expect(palette(page).getByRole("group", { name: "Sources" })).toHaveCount(0);
  });

  for (const { status, says } of [
    { status: 429, says: "That’s a lot of questions at once. Try again in a minute." },
    { status: 502, says: "Ask is unavailable right now." },
  ]) {
    test(`a ${status} from the API says so, and Ask can be tried again`, async ({ page }) => {
      await page.route("**/api/ask", (route) => route.fulfill({ status, body: "{}" }));
      await openPalette(page);
      await input(page).fill("Submariner 16610");
      await askRow(page).click();

      await expect(answer(page)).toHaveText(says);
      await expect(askRow(page)).toBeVisible();
    });
  }
});
