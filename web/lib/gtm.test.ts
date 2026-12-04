// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gtmBootScript, gtmNoscriptUrl, gtmScriptUrl, resolveGtm, type GtmConfig } from "./gtm";

describe("resolveGtm", () => {
  it("is off without an ID", () => {
    expect(resolveGtm({})).toBeNull();
  });

  it("loads the bare Live container only in production", () => {
    expect(resolveGtm({ NEXT_PUBLIC_GTM_ID: "GTM-X" })).toBeNull();
    expect(resolveGtm({ NEXT_PUBLIC_GTM_ID: "GTM-X", VERCEL_ENV: "preview" })).toBeNull();
    expect(resolveGtm({ NEXT_PUBLIC_GTM_ID: "GTM-X", VERCEL_ENV: "production" })).toEqual({
      id: "GTM-X",
    });
  });

  it("loads an Environment anywhere its parameters are set", () => {
    const env = {
      NEXT_PUBLIC_GTM_ID: "GTM-X",
      NEXT_PUBLIC_GTM_AUTH: "a",
      NEXT_PUBLIC_GTM_PREVIEW: "env-3",
    };
    expect(resolveGtm(env)).toEqual({ id: "GTM-X", auth: "a", preview: "env-3" });
    expect(resolveGtm({ ...env, VERCEL_ENV: "preview" })).toEqual({
      id: "GTM-X",
      auth: "a",
      preview: "env-3",
    });
  });

  it("refuses half an Environment", () => {
    expect(resolveGtm({ NEXT_PUBLIC_GTM_ID: "GTM-X", NEXT_PUBLIC_GTM_AUTH: "a" })).toBeNull();
    expect(
      resolveGtm({
        NEXT_PUBLIC_GTM_ID: "GTM-X",
        NEXT_PUBLIC_GTM_PREVIEW: "env-3",
        VERCEL_ENV: "production",
      })
    ).toBeNull();
  });
});

describe("URLs", () => {
  it("adds and encodes the Environment parameters", () => {
    expect(gtmScriptUrl({ id: "GTM-X", auth: "a b", preview: "env-3" })).toBe(
      "https://www.googletagmanager.com/gtm.js?id=GTM-X&gtm_auth=a%20b&gtm_preview=env-3&gtm_cookies_win=x"
    );
    expect(gtmNoscriptUrl({ id: "GTM-X", auth: "a", preview: "env-3" })).toBe(
      "https://www.googletagmanager.com/ns.html?id=GTM-X&gtm_auth=a&gtm_preview=env-3&gtm_cookies_win=x"
    );
  });

  it("Live has no Environment parameters", () => {
    expect(gtmScriptUrl({ id: "GTM-X" })).toBe("https://www.googletagmanager.com/gtm.js?id=GTM-X");
  });
});

describe("gtmBootScript", () => {
  const config: GtmConfig = { id: "GTM-X", auth: "a", preview: "env-3" };
  const run = () => new Function(gtmBootScript(config))();
  const entries = () =>
    (window.dataLayer ?? []).map((e) =>
      Object.prototype.toString.call(e) === "[object Arguments]"
        ? Array.from(e as ArrayLike<unknown>)
        : e
    );
  const gtmScript = () =>
    document.querySelector<HTMLScriptElement>('script[src*="googletagmanager.com/gtm.js"]');
  const denied = {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  };

  beforeEach(() => {
    delete window.dataLayer;
    // jsdom would try to fetch the script; an inert first script is enough for insertBefore.
    document.head.innerHTML = "<script></script>";
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("sets the consent default first: analytics on, ads off", () => {
    run();
    expect(entries()[0]).toEqual([
      "consent",
      "default",
      { ...denied, analytics_storage: "granted" },
    ]);
  });

  it("applies a stored opt-out before gtm.js", () => {
    localStorage.setItem("consent", '{"v":1,"analytics":false,"ads":false}');
    run();
    const all = entries();
    const update = all.findIndex((e) => Array.isArray(e) && e[1] === "update");
    const start = all.findIndex((e) => (e as { event?: string }).event === "gtm.js");
    expect(all[update]).toEqual(["consent", "update", denied]);
    expect(start).toBeGreaterThan(update);
  });

  it("applies a stored choice before gtm.js", () => {
    localStorage.setItem("consent", '{"v":1,"analytics":true,"ads":false}');
    run();
    const all = entries();
    const update = all.findIndex((e) => Array.isArray(e) && e[1] === "update");
    const start = all.findIndex((e) => (e as { event?: string }).event === "gtm.js");
    expect(all[update]).toEqual(["consent", "update", { ...denied, analytics_storage: "granted" }]);
    expect(update).toBeGreaterThan(0);
    expect(start).toBeGreaterThan(update);
  });

  it("ignores a stored choice from another version", () => {
    localStorage.setItem("consent", '{"v":0,"analytics":true,"ads":true}');
    run();
    expect(entries().some((e) => Array.isArray(e) && e[1] === "update")).toBe(false);
  });

  it("pushes user_theme", () => {
    localStorage.setItem("theme", "dark");
    run();
    expect(entries()).toContainEqual({ user_theme: "dark" });
  });

  it("defaults user_theme to system", () => {
    run();
    expect(entries()).toContainEqual({ user_theme: "system" });
  });

  it("loads the container", () => {
    run();
    expect(gtmScript()?.src).toBe(gtmScriptUrl(config));
    expect(gtmScript()?.async).toBe(true);
  });

  it("tolerates throwing storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(run).not.toThrow();
    expect(entries().some((e) => Array.isArray(e) && e[1] === "update")).toBe(false);
    expect(gtmScript()?.src).toBe(gtmScriptUrl(config));
  });
});
