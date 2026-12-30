import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * Runs against the full stack: the Worker under `wrangler dev` on a throwaway local D1, the .NET API,
 * and `next start` built from API data after the fixture Posts are ingested.
 * See https://playwright.dev/docs/test-configuration.
 */
import {
  adminToken,
  apiPort,
  apiUrl,
  ingestToken,
  revalidateSecret,
  webPort,
  workerPort,
  workerSecret,
} from "./stack";

const d1State = path.join(__dirname, ".wrangler-state");

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: `http://localhost:${webPort}`,
    trace: "on-first-retry",
  },

  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // The build loads a GTM Environment (below); E2E never reaches Google.
        launchOptions: { args: ["--host-resolver-rules=MAP www.googletagmanager.com ~NOTFOUND"] },
      },
    },
  ],

  // Started in order; each waits for the one before it to answer.
  webServer: [
    {
      name: "worker",
      command: [
        `rm -rf "${d1State}"`,
        `npx wrangler d1 migrations apply DB --local --persist-to "${d1State}"`,
        `npx wrangler dev --local --ip 127.0.0.1 --port ${workerPort} --persist-to "${d1State}" --var WORKER_SECRET:${workerSecret} --var SERVE_IMAGES:true --show-interactive-dev-session=false`,
      ].join(" && "),
      cwd: "../worker",
      // The Worker answers 401 without the secret, which Playwright counts as up.
      url: `http://127.0.0.1:${workerPort}`,
      reuseExistingServer: false,
      timeout: 120 * 1000,
    },
    {
      name: "api",
      command: "dotnet run --project api/src/Api --no-launch-profile",
      cwd: "..",
      env: {
        ASPNETCORE_URLS: apiUrl,
        Worker__BaseUrl: `http://127.0.0.1:${workerPort}`,
        Worker__Secret: workerSecret,
        Ingest__Token: ingestToken,
        // The Worker serves images locally, standing in for the R2 custom domain.
        Images__BaseUrl: `http://127.0.0.1:${workerPort}/public/`,
        // The Worker runs fully local (--local), so vectors use the API's deterministic fake.
        Search__Vector__Fake: "true",
        Admin__Token: adminToken,
        Access__SessionKey: "e2e-session-key-0123456789abcdef0123",
        // Reset emails are accepted without being sent; invite links point at this site.
        Resend__Fake: "true",
        Access__SiteUrl: `http://localhost:${webPort}`,
        // Every sign-in reaches the API from the one Next server, so the suite outruns the 10-a-minute default.
        Access__AttemptsPerMinute: "1000",
        // No Turnstile widget is rendered without a site key, so the API accepts any token here.
        Turnstile__Fake: "true",
        // E2E runs the stack as preview: Drafts are ingested and shown with a badge.
        Site__ShowDrafts: "true",
        Instagram__Fake: "true",
        Hevy__Fake: "true",
        // No Azure OpenAI key in E2E: "Ask" answers with the API's fixed fake reply.
        Ask__Fake: "true",
        // The site isn't up yet during the seeding ingest; that revalidation just logs a warning.
        Revalidation__Url: `http://localhost:${webPort}/api/revalidate`,
        Revalidation__Secret: revalidateSecret,
      },
      url: `${apiUrl}/health`,
      reuseExistingServer: false,
      timeout: 180 * 1000,
    },
    {
      name: "web",
      command: [
        "dotnet run --project api/src/Cli -- ingest e2e/fixtures/content --include-drafts",
        `curl -sf -X PUT ${apiUrl}/admin/instagram/token -H "Authorization: Bearer ${adminToken}" -H "Content-Type: application/json" -d '{"token":"e2e"}'`,
        `curl -sf -X POST ${apiUrl}/admin/instagram/refresh -H "Authorization: Bearer ${adminToken}"`,
        `curl -sf -X POST ${apiUrl}/admin/hevy/sync -H "Authorization: Bearer ${adminToken}"`,
        "npm run build",
        "npm run start",
      ].join(" && "),
      cwd: "..",
      env: {
        SL_API_URL: apiUrl,
        SL_INGEST_TOKEN: ingestToken,
        API_URL: apiUrl,
        PORT: String(webPort),
        REVALIDATE_SECRET: revalidateSecret,
        // Stands in for VERCEL_ENV=preview, so E2E can check the noindex header.
        SITE_NOINDEX: "true",
        // Stand in for a GTM Environment, so the boot script and consent card render. Blocked from the network.
        NEXT_PUBLIC_GTM_ID: "GTM-E2ETEST",
        NEXT_PUBLIC_GTM_AUTH: "e2e",
        NEXT_PUBLIC_GTM_PREVIEW: "env-e2e",
        // /lab's delivery numbers come from GitHub; E2E builds skip them and check the unavailable state.
        LAB_DELIVERY: "off",
      },
      url: `http://localhost:${webPort}`,
      reuseExistingServer: !process.env.CI,
      timeout: 300 * 1000,
    },
  ],
});
