import type { ClientList } from "./api";
import { formatDate } from "./utils";

type Client = ClientList["clients"][number];

/** Where a Client's access stands, in a few words. An open invite shows beside a login that still works. */
export function accessStatus({ hasLogin, inviteExpiresAt }: Client): string {
  if (!inviteExpiresAt) return hasLogin ? "Active" : "Not invited";
  const expires = `link expires ${formatDate(inviteExpiresAt, "MMM d")}`;
  return hasLogin ? `Active; invited again, ${expires}` : `Invited, ${expires}`;
}
