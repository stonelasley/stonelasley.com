import { test, expect, type Page } from "@playwright/test";

const palette = (page: Page) => page.getByRole("dialog", { name: "Search" });
const input = (page: Page) => palette(page).getByRole("combobox", { name: "Search Posts" });
const answer = (page: Page) => palette(page).getByRole("status", { name: "Answer" });

// Keyboard shortcuts only work once the header has hydrated.
async function ask(page: Page, question: string) {
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Search" })).toHaveAttribute(
    "data-ready",
    "true"
  );
  await page.keyboard.press("Meta+k");
  await input(page).fill(question);
  await palette(page)
    .getByRole("option", { name: `Ask “${question}”` })
    .click();
}

// E2E runs the API with Ask__Fake: the model's reply is fixed, but retrieval and its cosine floor are real
// (over the bag-of-words vector fake), so whether a question is answered still depends on the Posts.
test.describe("Ask", () => {
  test("answers in the palette and links the Post it drew on", async ({ page }) => {
    await ask(page, "stir the oats and water, cook, then fold in the whey");

    await expect(answer(page)).toContainText(
      "This is the fake model's answer, from the closest Post [1]."
    );
    const source = answer(page).getByRole("list", { name: "Sources" }).getByRole("link");
    await expect(source).toHaveText(["Fixture protein oats"]);

    await source.click();
    await expect(page).toHaveURL(/\/recipes\/fixture-protein-oats$/);
    await expect(palette(page)).toBeHidden();
  });

  test("says so when no Post is close to the question", async ({ page }) => {
    await ask(page, "quarterly mortgage escrow paperwork deadlines");

    await expect(answer(page)).toContainText("I don’t have a Post that answers that.");
    await expect(answer(page).getByRole("list", { name: "Sources" })).toHaveCount(0);
  });
});
