// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({ Hanken_Grotesk: () => ({ variable: "font-hanken" }) }));
vi.mock("@vercel/analytics/next", () => ({ Analytics: () => null }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ConsentCard", () => ({ ConsentCard: () => null }));
vi.mock("@/components/OutboundLinkTracker", () => ({ OutboundLinkTracker: () => null }));

const token = "0123456789abcdef0123456789abcdef";

// The layout's <head> scripts in document order (the order a browser runs them), with a GTM container set.
async function headScripts(): Promise<string[]> {
  vi.stubEnv("NEXT_PUBLIC_GTM_ID", "GTM-TEST");
  vi.stubEnv("NEXT_PUBLIC_GTM_AUTH", "test");
  vi.stubEnv("NEXT_PUBLIC_GTM_PREVIEW", "env-test");
  const { default: RootLayout } = await import("./layout");
  const html = renderToStaticMarkup(<RootLayout>{null}</RootLayout>);
  const head = new DOMParser().parseFromString(html, "text/html").head;
  return [...head.querySelectorAll("script")].map((script) => script.textContent ?? "");
}

afterEach(() => {
  delete (window as { dataLayer?: unknown }).dataLayer;
  delete window.__accessInvite;
  history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
});

describe("RootLayout", () => {
  it("moves an invite link's token out of the URL before GTM's boot script runs", async () => {
    const scripts = await headScripts();
    let hashAtGtmBoot: string | undefined;
    let layer: unknown;
    // The boot script's first act is to assign window.dataLayer; record the fragment at that moment.
    Object.defineProperty(window, "dataLayer", {
      configurable: true,
      get: () => layer,
      set: (value) => {
        hashAtGtmBoot ??= location.hash;
        layer = value;
      },
    });
    history.replaceState(null, "", `/access/setup#invite=${token}`);

    for (const script of scripts) new Function(script)();

    expect(hashAtGtmBoot).toBe("");
    expect(window.__accessInvite).toBe(token);
  });
});
