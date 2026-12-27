// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { isApplePlatform, platformScript } from "./platform";

const windowsUserAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const macUserAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";

// What browsers report: Chromium's userAgentData first, then navigator.platform, then the user agent.
const cases = [
  {
    name: "Chrome on Windows",
    hints: {
      userAgentData: { platform: "Windows" },
      platform: "Win32",
      userAgent: windowsUserAgent,
    },
    apple: false,
  },
  {
    name: "Chrome on macOS",
    hints: { userAgentData: { platform: "macOS" }, platform: "MacIntel", userAgent: macUserAgent },
    apple: true,
  },
  {
    name: "Firefox on Linux",
    hints: {
      platform: "Linux x86_64",
      userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
    },
    apple: false,
  },
  {
    name: "Safari on macOS",
    hints: { platform: "MacIntel", userAgent: macUserAgent },
    apple: true,
  },
  {
    name: "Safari on iPhone",
    hints: {
      platform: "iPhone",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)",
    },
    apple: true,
  },
  {
    name: "a Windows user agent alone",
    hints: { platform: "", userAgent: windowsUserAgent },
    apple: false,
  },
  {
    name: "a macOS user agent alone",
    hints: { platform: "", userAgent: macUserAgent },
    apple: true,
  },
];

afterEach(() => document.documentElement.removeAttribute("data-apple"));

describe("isApplePlatform", () => {
  it.each(cases)("$name: $apple", ({ hints, apple }) => {
    expect(isApplePlatform(hints)).toBe(apple);
  });
});

describe("platformScript", () => {
  it.each(cases)("$name: marks <html> only on Apple platforms", ({ hints, apple }) => {
    new Function("navigator", platformScript)(hints);

    expect(document.documentElement.hasAttribute("data-apple")).toBe(apple);
  });
});
