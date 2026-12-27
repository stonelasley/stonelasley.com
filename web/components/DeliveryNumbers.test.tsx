// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { FetchedDelivery } from "@/lib/lab";
import { DeliveryNumbers } from "./DeliveryNumbers";

afterEach(cleanup);

const fetched: FetchedDelivery = {
  status: "fetched",
  asOf: "2026-12-18T12:59:14.738Z",
  mergedPrs: 66,
  agentCommits: { tagged: 39, total: 72 },
  timeToMerge: { medianMs: 4_967_500, prs: 58, since: "2026-09-19" },
  prGate: { passed: 83, failed: 17, other: 0 },
};

/** The value shown under a stat's label. */
function valueOf(label: string) {
  return screen.getByText(label).nextElementSibling?.textContent;
}

describe("DeliveryNumbers", () => {
  it("shows each number with what it counts, under the build's date", () => {
    render(<DeliveryNumbers delivery={fetched} />);

    expect(screen.getByText("December 18, 2026")).toHaveProperty("dateTime", fetched.asOf);
    expect(valueOf("PRs merged")).toBe("66");
    expect(valueOf("Agent-authored commits")).toBe("54%");
    expect(screen.getByText("Claude-Session:").closest("dd")?.textContent).toContain(
      "39 of the 72 commits on master have a Claude-Session: line"
    );
    expect(valueOf("Median time to merge")).toBe("1 h 23 min");
    expect(screen.getByText(/58 PRs merged since September 19, 2026/)).toBeTruthy();
    expect(valueOf("PR Gate pass rate")).toBe("83%");
    expect(screen.getByText(/83 of the last 100 completed runs/)).toBeTruthy();
  });

  it("leaves cancelled runs out of the pass rate, and says so", () => {
    render(
      <DeliveryNumbers delivery={{ ...fetched, prGate: { passed: 9, failed: 1, other: 2 } }} />
    );

    expect(valueOf("PR Gate pass rate")).toBe("90%");
    expect(screen.getByText(/2 cancelled or skipped count as neither/)).toBeTruthy();
  });

  it("marks one number unavailable without hiding the rest", () => {
    render(<DeliveryNumbers delivery={{ ...fetched, prGate: null }} />);

    expect(valueOf("PR Gate pass rate")).toBe("Unavailable");
    expect(valueOf("PRs merged")).toBe("66");
  });

  it.each([
    ["failed", /GitHub didn't answer while the site was built/],
    ["skipped", /This build didn't ask GitHub for them/],
  ] as const)("says the numbers are unavailable when %s, and shows none", (status, reason) => {
    render(<DeliveryNumbers delivery={{ status }} />);

    expect(screen.getByText(/Delivery numbers are unavailable for this build/)).toBeTruthy();
    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.queryByText("PRs merged")).toBeNull();
  });
});
