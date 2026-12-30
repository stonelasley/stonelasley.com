import { test, expect } from "@playwright/test";
import { clientAlex, webPort } from "../stack";
import { unlock } from "./access";

test.describe("Private Posts", () => {
  test.describe.configure({ mode: "serial" });

  test("a Private Post is not found without signing in", async ({ page }) => {
    const response = await page.goto("/training/fixture-alex-plan");

    expect(response?.status()).toBe(404);
    await page.goto("/training");
    await expect(page.getByRole("link", { name: "Alex's fixture plan" })).toHaveCount(0);
  });

  test("a Client reads their Posts and the shared library, uncached, and never another Client's", async ({
    page,
  }) => {
    await unlock(page, clientAlex);

    const response = await page.goto("/training/fixture-alex-plan");
    await expect(
      page.getByRole("heading", { level: 1, name: "Alex's fixture plan" })
    ).toBeVisible();
    expect(response?.headers()["cache-control"]).toContain("no-store");
    await page.goto("/training/fixture-clients-library");
    await expect(
      page.getByRole("heading", { level: 1, name: "Fixture Clients library" })
    ).toBeVisible();

    expect((await page.goto("/training/fixture-sam-plan"))?.status()).toBe(404);

    // Public pages still work while signed in.
    await page.goto("/ai-development/testing-at-the-seams");
    await expect(
      page.getByRole("heading", { level: 1, name: "Testing at the seams" })
    ).toBeVisible();
  });

  test("“Your content” lists the Client's Posts and the shared library, with no public filler", async ({
    page,
  }) => {
    await unlock(page, clientAlex);

    await expect(page.getByRole("heading", { level: 1, name: "Your content" })).toBeVisible();
    const titles = page.getByRole("main").getByRole("article").getByRole("link");
    await expect(titles).toHaveText([
      "Fixture Clients library",
      "Alex's fixture plan",
      "Fixture meal plan",
    ]);
  });

  test("“Your content” asks to sign in without a valid cookie", async ({ browser }) => {
    const context = await browser.newContext();
    await context.addCookies([
      { name: "sl_access", value: "forged.value", url: "http://localhost:3000" },
    ]);
    const page = await context.newPage();

    await page.goto("/your-content");

    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByRole("article")).toHaveCount(0);
    await context.close();
  });

  test("an invite link's token is out of the URL before GTM's boot script runs", async ({
    page,
  }) => {
    const urlsAtGtmBoot: string[] = [];
    await page.exposeFunction("recordGtmBoot", (url: string) => urlsAtGtmBoot.push(url));
    // GTM's boot script (lib/gtm.ts) starts by assigning window.dataLayer: record the URL at that moment, on
    // every page. Analytics reads location from then on, so the fragment must already be gone.
    await page.addInitScript(() => {
      let layer: unknown;
      Object.defineProperty(window, "dataLayer", {
        configurable: true,
        get: () => layer,
        set: (value) => {
          if (layer === undefined) {
            (window as unknown as { recordGtmBoot(url: string): void }).recordGtmBoot(
              location.href
            );
          }
          layer = value;
        },
      });
    });

    await page.goto("/access/setup#invite=0123456789abcdef0123456789abcdef");

    await expect.poll(() => urlsAtGtmBoot[0]).toBe(`http://localhost:${webPort}/access/setup`);
    expect(urlsAtGtmBoot.join(" ")).not.toContain("invite=");
  });
});
