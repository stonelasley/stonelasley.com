// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  allowChoice,
  declineChoice,
  readConsent,
  saveConsent,
  toConsentState,
} from "./consent";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("consent store", () => {
  it("round-trips a choice", () => {
    saveConsent({ analytics: true, ads: false });
    expect(readConsent()).toEqual({ analytics: true, ads: false });
  });

  it("stores the versioned shape", () => {
    saveConsent(declineChoice);
    expect(localStorage.getItem("consent")).toBe('{"v":1,"analytics":false,"ads":false}');
  });

  it("returns null when nothing is stored", () => {
    expect(readConsent()).toBeNull();
  });

  it("ignores an older version", () => {
    localStorage.setItem("consent", '{"v":0,"analytics":true,"ads":true}');
    expect(readConsent()).toBeNull();
  });

  it("ignores malformed JSON", () => {
    localStorage.setItem("consent", "{");
    expect(readConsent()).toBeNull();
  });

  it("returns null when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readConsent()).toBeNull();
  });

  it("swallows storage errors on save", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveConsent(allowChoice)).not.toThrow();
  });
});

describe("toConsentState", () => {
  it("treats no choice as all denied", () => {
    expect(toConsentState(null)).toEqual({
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  });

  it("grants analytics only on Allow", () => {
    expect(toConsentState(allowChoice)).toEqual({
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  });

  it("moves the three ad signals together", () => {
    expect(toConsentState({ analytics: false, ads: true })).toMatchObject({
      analytics_storage: "denied",
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
    });
  });
});
