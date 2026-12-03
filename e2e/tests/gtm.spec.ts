import { test, expect } from "@playwright/test";
import { readDataLayer } from "./datalayer";

const denied = {
  analytics_storage: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
};

test.describe("Google Tag Manager", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("loads the Environment container after the consent default", async ({ page }) => {
    await page.goto("/");

    const src = await page
      .locator('script[src*="gtm.js?id=GTM-E2ETEST"]')
      .getAttribute("src");
    expect(src).toContain("gtm_auth=e2e");
    expect(src).toContain("gtm_preview=env-e2e");
    expect((await readDataLayer(page))[0]).toEqual([
      "consent",
      "default",
      { ...denied, wait_for_update: 500 },
    ]);
  });

  test("applies a stored choice before gtm.js", async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem("consent", '{"v":1,"analytics":true,"ads":false}')
    );
    await page.goto("/");

    const entries = await readDataLayer(page);
    const update = entries.findIndex((e) => Array.isArray(e) && e[1] === "update");
    const start = entries.findIndex((e) => (e as { event?: string }).event === "gtm.js");
    expect(entries[update]).toEqual([
      "consent",
      "update",
      { ...denied, analytics_storage: "granted" },
    ]);
    expect(start).toBeGreaterThan(update);
  });
});
