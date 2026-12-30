import { test, expect } from "@playwright/test";
import { clientOwner, clientSam, webPort } from "../stack";
import { inviteLink, revokeAccess, setUp, signIn } from "./access";

const ownerPassword = "a longer owner password";

test.describe("Client logins", () => {
  test.describe.configure({ mode: "serial" });

  test("Stone previews a plan, sends a link, and the Client sets up their own password", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    revokeAccess(clientSam); // a retry reruns the whole group, so start from no access
    const stone = await (await browser.newContext()).newPage();
    await setUp(stone, inviteLink(clientOwner), "casey@example.com", ownerPassword);
    await expect(stone).toHaveURL(/fixture-clients-library$/); // the one Private Post Casey is sent

    // Preview Sam's plan before Sam has any access.
    await stone.goto("/your-content");
    await stone.getByRole("link", { name: "Manage Clients" }).click();
    const sam = stone.getByRole("listitem").filter({ hasText: "Sam Sample" }).first();
    await expect(sam.getByText("Not invited")).toBeVisible();
    await sam.getByRole("link", { name: "Sam's fixture plan" }).click();
    await expect(
      stone.getByRole("heading", { level: 1, name: "Sam's fixture plan" })
    ).toBeVisible();

    await stone.goto("/clients");
    await sam.getByRole("button", { name: "Create invite link" }).click();
    const link = await sam.getByLabel("Invite link for Sam Sample").inputValue();
    expect(link).toContain(`http://localhost:${webPort}/access/setup#invite=`);
    await expect(sam.getByText(/^Invited, link expires/)).toBeVisible();

    // Sam opens it. A password that's too short can be fixed without opening the link again.
    const phone = await (await browser.newContext()).newPage();
    const token = link.split("#invite=")[1];
    const urls: string[] = [];
    phone.on("request", (request) =>
      urls.push(request.url().split("#")[0], request.headers()["referer"] ?? "")
    );
    await phone.goto(link);
    await expect(phone).toHaveURL(/\/access\/setup$/);
    await phone.getByLabel("Email", { exact: true }).fill("casey@example.com");
    await phone.getByLabel("Choose a password").fill("sam's own password");
    await phone.getByRole("button", { name: "Set up and open" }).click();
    await expect(phone.getByRole("main").getByRole("alert")).toHaveText(
      "Another login already uses that email."
    );
    await phone.getByLabel("Email", { exact: true }).fill("sam@example.com");
    await phone.getByLabel("Choose a password").fill("sam's own password");
    await phone.getByRole("button", { name: "Set up and open" }).click();
    await expect(phone).toHaveURL(/\/your-content$/);
    await expect(
      phone.getByRole("main").getByRole("link", { name: "Sam's fixture plan" })
    ).toBeVisible();
    expect(urls.join(" ")).not.toContain(token);
    const cookie = (await phone.context().cookies()).find((c) => c.name === "sl_access");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
    expect((await phone.goto("/clients"))?.status()).toBe(404);

    // The link is spent.
    const other = await (await browser.newContext()).newPage();
    await setUp(other, link, "someone@example.com", "another password");
    await expect(other.getByRole("main").getByRole("alert")).toContainText("already used");
  });

  test("the Client signs in on another device, and out again", async ({ page }) => {
    await signIn(page, "sam@example.com", "not the password");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "That email and password didn't work."
    );

    await signIn(page, "sam@example.com", "sam's own password");
    await expect(page).toHaveURL(/\/your-content/);
    expect((await page.goto("/training/fixture-sam-plan"))?.status()).toBe(200);
    expect((await page.goto("/training/fixture-alex-plan"))?.status()).toBe(404);

    await page.goto("/your-content");
    await page.getByRole("button", { name: "Sign out on this device" }).click();
    await expect(page).toHaveURL(/\/access$/);
    expect((await page.goto("/training/fixture-sam-plan"))?.status()).toBe(404);
  });

  test("a forgotten password gets the same answer for any email", async ({ page }) => {
    await page.goto("/access");
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    // Both pages have an Email field, so wait for the second.
    await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
    await page.getByLabel("Email", { exact: true }).fill("nobody@example.com");
    await page.getByRole("button", { name: "Email me a link" }).click();

    await expect(page.getByRole("status")).toContainText("If that email has a login");
  });

  test("Stone revokes access from the Clients page", async ({ page, browser }) => {
    const phone = await (await browser.newContext()).newPage();
    await signIn(phone, "sam@example.com", "sam's own password");
    await expect(phone).toHaveURL(/\/your-content/);

    await signIn(page, "casey@example.com", ownerPassword);
    await expect(page).toHaveURL(/\/your-content/);
    await page.goto("/clients");
    const sam = page.getByRole("listitem").filter({ hasText: "Sam Sample" }).first();
    await expect(sam.getByText("Active", { exact: true })).toBeVisible();
    await sam.getByRole("button", { name: "Revoke access" }).click();
    await sam.getByRole("button", { name: "Yes, end Sam Sample's access" }).click();
    await expect(sam.getByText("Not invited")).toBeVisible();

    expect((await phone.goto("/training/fixture-sam-plan"))?.status()).toBe(404);
  });

  test("the Clients page doesn't exist for anyone else", async ({ page }) => {
    expect((await page.goto("/clients"))?.status()).toBe(404);
  });
});
