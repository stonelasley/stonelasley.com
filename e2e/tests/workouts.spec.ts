import { test, expect } from "@playwright/test";

// The split comes from the API's Hevy fake (see playwright.config.ts).

test("Training links to the current split, with each routine's exercises, sets and rest", async ({
  page,
}) => {
  await page.goto("/training");
  await expect(page.getByText("Fixture push · Fixture legs")).toBeVisible();
  await page.getByRole("link", { name: "My current split" }).click();

  await expect(page).toHaveURL(/\/workouts$/);
  await expect(page.getByRole("heading", { level: 1, name: "My current split" })).toBeVisible();
  const push = page.getByRole("region", { name: "Fixture push" });
  await expect(push.getByRole("row", { name: /Bench Press/ })).toContainText(
    /1 × 12 warm-up\s*3 × 6–8\s*2 min 30 s/
  );
  await expect(push.getByText("Superset A")).toHaveCount(2);
  await expect(
    page.getByRole("region", { name: "Fixture legs" }).getByRole("row", { name: /Plank/ })
  ).toContainText("1 × 1 min");
});

test("the sitemap lists the split", async ({ request }) => {
  expect(await (await request.get("/sitemap.xml")).text()).toContain(
    "<loc>https://stonelasley.com/workouts</loc>"
  );
});
