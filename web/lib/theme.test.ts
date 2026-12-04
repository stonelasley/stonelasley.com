// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chooseTheme } from "./theme";

beforeEach(() => {
  window.dataLayer = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("chooseTheme", () => {
  it("pushes theme_change and updates the user_theme property", () => {
    chooseTheme("dark");
    expect(window.dataLayer).toEqual([
      { event: "theme_change", theme: "dark" },
      { user_theme: "dark" },
    ]);
  });
});
