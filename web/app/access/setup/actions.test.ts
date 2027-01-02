import { beforeEach, describe, expect, it, vi } from "vitest";
import { setUpLogin } from "@/lib/api";
import { setUp } from "./actions";

vi.mock("@/lib/api", () => ({ setUpLogin: vi.fn(), getYourContent: vi.fn() }));

const submit = (check?: string) => {
  const form = new FormData();
  form.set("email", "alex@example.com");
  if (check !== undefined) form.set("cf-turnstile-response", check);
  return setUp({ problem: null, email: "" }, form);
};

describe("setUp", () => {
  beforeEach(() => vi.mocked(setUpLogin).mockReset().mockResolvedValue({ error: "refused" }));

  it("says so when the Turnstile widget hasn't passed, without asking the API", async () => {
    expect((await submit("")).problem?.error).toBe("unchecked");
    expect(setUpLogin).not.toHaveBeenCalled();
  });

  it("asks the API when it has, or when there's no widget", async () => {
    await submit("solved");
    await submit();
    expect(vi.mocked(setUpLogin).mock.calls.map((call) => call[3])).toEqual(["solved", "local"]);
  });
});
