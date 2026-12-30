import { describe, expect, it } from "vitest";
import { accessStatus } from "./clients";

const client = {
  id: "01JBX5Q7Z9K3M8N2P4R6T0V1WA",
  name: "Alex Example",
  owner: false,
  hasLogin: false,
  hasAccessCode: false,
  inviteExpiresAt: null,
};
const inviteExpiresAt = "2026-10-08T12:00:00.000Z";

describe("accessStatus", () => {
  it.each([
    [{}, "Not invited"],
    [{ inviteExpiresAt }, "Invited, link expires Oct 8"],
    [{ hasLogin: true }, "Active"],
    [{ hasAccessCode: true }, "Active with an older Access Code"],
    [
      { hasAccessCode: true, inviteExpiresAt },
      "Active with an older Access Code; invited, link expires Oct 8",
    ],
  ])("%o reads as %s", (access, status) => {
    expect(accessStatus({ ...client, ...access })).toBe(status);
  });
});
