import { execFileSync } from "node:child_process";
import { adminToken, apiUrl, repoRoot } from "../stack";

// A made-up address: E2E's API has the fake sender (Resend__Fake), so nothing is sent.
const email = "alex@example.com";

function sl(...args: string[]): string {
  return execFileSync("dotnet", ["run", "--project", "api/src/Cli", "--", ...args], {
    cwd: repoRoot,
    env: { ...process.env, SL_API_URL: apiUrl, SL_ADMIN_TOKEN: adminToken },
    encoding: "utf8",
  });
}

/** `sl issue`: a new Access Code (stdout's first line) and its emailed link (the second), revoking any earlier code. */
export function issueCode(clientId: string): { code: string; link: string } {
  const [code, link] = sl("issue", clientId, email).trim().split("\n");
  return { code: code.trim(), link: link.trim() };
}

/** `sl revoke`: the Client's current code stops working. */
export function revokeCode(clientId: string) {
  sl("revoke", clientId);
}
