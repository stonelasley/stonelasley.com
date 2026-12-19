import { test, expect, type Page, type Request } from "@playwright/test";
import { clientAlex, webPort } from "../stack";
import { issueCode, revokeCode } from "./access";

async function unlock(page: Page, code: string) {
  await page.goto("/access");
  await page.getByLabel("Access Code").fill(code);
  await page.getByRole("button", { name: "Unlock" }).click();
}

test.describe("Access Codes", () => {
  test.describe.configure({ mode: "serial" });

  test("a Private Post is not found without a code", async ({ page }) => {
    const response = await page.goto("/training/fixture-alex-plan");

    expect(response?.status()).toBe(404);
    await page.goto("/training");
    await expect(page.getByRole("link", { name: "Alex's fixture plan" })).toHaveCount(0);
  });

  test("a wrong code fails clearly without saying why", async ({ page }) => {
    await unlock(page, "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA");

    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That code didn't work.");
  });

  test("a code unlocks the Client's Posts and the shared library, stays unlocked, and never another Client's", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await unlock(page, issueCode(clientAlex).code);
    await expect(page.getByText("Unlocked for Alex Example.")).toBeVisible();

    const cookie = (await page.context().cookies()).find((c) => c.name === "sl_access");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });

    await page.goto("/training/fixture-alex-plan");
    await expect(
      page.getByRole("heading", { level: 1, name: "Alex's fixture plan" })
    ).toBeVisible();
    await page.goto("/training/fixture-clients-library");
    await expect(
      page.getByRole("heading", { level: 1, name: "Fixture Clients library" })
    ).toBeVisible();

    expect((await page.goto("/training/fixture-sam-plan"))?.status()).toBe(404);

    // Public pages still work while unlocked.
    await page.goto("/ai-development/testing-at-the-seams");
    await expect(
      page.getByRole("heading", { level: 1, name: "Testing at the seams" })
    ).toBeVisible();
  });

  test("Private Posts are served uncached", async ({ page }) => {
    await unlock(page, issueCode(clientAlex).code);

    const response = await page.goto("/training/fixture-alex-plan");

    expect(response?.headers()["cache-control"]).toContain("no-store");
  });

  test("“Your content” lists the Client's Posts and the shared library, with no public filler", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await unlock(page, issueCode(clientAlex).code);
    await page.getByRole("link", { name: "See your content" }).click();

    await expect(page).toHaveURL(/\/your-content$/);
    await expect(page.getByRole("heading", { level: 1, name: "Your content" })).toBeVisible();
    const titles = page.getByRole("main").getByRole("article").getByRole("link");
    await expect(titles).toHaveText(["Fixture Clients library", "Alex's fixture plan"]);
  });

  test("“Your content” asks for a code without a valid cookie", async ({ browser }) => {
    const context = await browser.newContext();
    await context.addCookies([
      { name: "sl_access", value: "forged.value", url: "http://localhost:3000" },
    ]);
    const page = await context.newPage();

    await page.goto("/your-content");

    await expect(page.getByLabel("Access Code")).toBeVisible();
    await expect(page.getByRole("main").getByRole("article")).toHaveCount(0);
    await context.close();
  });

  test("an emailed link unlocks without typing and leaves no code in the URL", async ({ page }) => {
    test.setTimeout(90_000);
    const { code, link } = issueCode(clientAlex);
    expect(link).toBe(`http://localhost:${webPort}/access#code=${code}`);

    await page.goto(link);

    await expect(page.getByText("Unlocked for Alex Example.")).toBeVisible();
    expect(page.url()).not.toContain("#");
    expect(page.url()).not.toContain(code);
  });

  test("no request during a link's unlock carries the code in its URL", async ({ page }) => {
    test.setTimeout(90_000);
    const { code, link } = issueCode(clientAlex);
    const requests: Request[] = [];
    page.on("request", (request) => requests.push(request));

    await page.goto(link);
    await expect(page.getByText("Unlocked for Alex Example.")).toBeVisible();

    expect(requests.map((r) => new URL(r.url()).pathname)).toContain("/access/unlock");
    for (const request of requests) {
      // A fragment never leaves the browser, so what's sent is the rest of the URL, and the Referer.
      expect(request.url().split("#")[0]).not.toContain(code);
      expect(request.headers()["referer"] ?? "").not.toContain(code);
    }
  });

  test("a link's code is out of the URL before GTM's boot script runs", async ({ page }) => {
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

    await page.goto("/access#code=AAAA-AAAA-AAAA-AAAA-AAAA-AAAA");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That code didn't work.");

    await expect.poll(() => urlsAtGtmBoot[0]).toBe(`http://localhost:${webPort}/access`);
    expect(urlsAtGtmBoot.join(" ")).not.toContain("code=");
  });

  test("a link with a wrong code fails once, without looping", async ({ page }) => {
    const unlocks = countUnlocks(page);

    await page.goto("/access#code=AAAA-AAAA-AAAA-AAAA-AAAA-AAAA");

    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That code didn't work.");
    await page.waitForLoadState("networkidle");
    expect(unlocks()).toBe(1);
    expect(page.url()).not.toContain("#");
  });

  test("a revoked code's link fails the same way", async ({ page }) => {
    test.setTimeout(90_000);
    const { link } = issueCode(clientAlex);
    revokeCode(clientAlex);
    const unlocks = countUnlocks(page);

    await page.goto(link);

    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That code didn't work.");
    await page.waitForLoadState("networkidle");
    expect(unlocks()).toBe(1);
  });
});

/** How many times the page has posted the Access Code form so far. */
function countUnlocks(page: Page): () => number {
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/access/unlock")
      posts++;
  });
  return () => posts;
}
