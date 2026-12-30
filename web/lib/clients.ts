import type { ClientList } from "./api";
import { formatDate } from "./utils";

type Client = ClientList["clients"][number];

/** Where a Client's access stands, in a few words. An open invite shows beside whatever already works. */
export function accessStatus(client: Client): string {
  const now = client.hasLogin
    ? "Active"
    : client.hasAccessCode
      ? "Active with an older Access Code"
      : null;
  const invite = client.inviteExpiresAt
    ? `invited, link expires ${formatDate(client.inviteExpiresAt, "MMM d")}`
    : null;
  if (now && invite) return `${now}; ${invite}`;
  if (invite) return invite.replace("invited", "Invited");
  return now ?? "Not invited";
}
