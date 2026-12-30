import { execFileSync } from "node:child_process";
import type { Page } from "@playwright/test";
import { adminToken, apiUrl, repoRoot } from "../stack";

function sl(...args: string[]): string {
  return execFileSync("dotnet", ["run", "--project", "api/src/Cli", "--", ...args], {
    cwd: repoRoot,
    env: { ...process.env, SL_API_URL: apiUrl, SL_ADMIN_TOKEN: adminToken },
    encoding: "utf8",
  });
}

/** `sl invite`: a one-use link the Client sets up their login with. */
export function inviteLink(clientId: string): string {
  return sl("invite", clientId).trim().split("\n")[0].trim();
}

/** `sl revoke`: the Client's login and open invite stop working. */
export function revokeAccess(clientId: string) {
  sl("revoke", clientId);
}

/** Opens an invite link and sets up a login with it. */
export async function setUp(page: Page, link: string, email: string, password: string) {
  await page.goto(link);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Choose a password").fill(password);
  await page.getByRole("button", { name: "Set up and open" }).click();
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/access");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs a Client in through a new invite, on whatever page that lands on. */
export async function unlock(page: Page, clientId: string) {
  await setUp(
    page,
    inviteLink(clientId),
    `${clientId.toLowerCase()}@example.com`,
    "a fixture password"
  );
  await page.waitForURL(/\/your-content$/);
}
