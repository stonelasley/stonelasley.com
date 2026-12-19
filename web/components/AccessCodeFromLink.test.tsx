// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessCodeFromLink, turnstileCallback } from "./AccessCodeFromLink";

const code = "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01";
let submit: ReturnType<typeof vi.spyOn<HTMLFormElement, "requestSubmit">>;

function renderForm({ turnstile, token }: { turnstile: boolean; token?: string }) {
  render(
    <form action="/access/unlock" method="post">
      <input id="code" name="code" required />
      {token !== undefined && (
        <input type="hidden" name="cf-turnstile-response" value={token} readOnly />
      )}
      <AccessCodeFromLink inputId="code" turnstile={turnstile} />
    </form>
  );
  return document.getElementById("code") as HTMLInputElement;
}

beforeEach(() => {
  submit = vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window[turnstileCallback];
  delete window.__accessLinkCode;
  history.replaceState(null, "", "/");
});

describe("AccessCodeFromLink", () => {
  it("does nothing without a code in the fragment", () => {
    history.replaceState(null, "", "/access");
    const input = renderForm({ turnstile: false });

    expect(input.value).toBe("");
    expect(submit).not.toHaveBeenCalled();
  });

  it("takes the code the head script moved out of the URL, once", () => {
    history.replaceState(null, "", "/access");
    window.__accessLinkCode = code;
    const input = renderForm({ turnstile: false });

    expect(input.value).toBe(code);
    expect(submit).toHaveBeenCalledOnce();
    expect(window.__accessLinkCode).toBeUndefined();
  });

  it("falls back to the fragment: clears it, fills the code and submits straight away without Turnstile", () => {
    history.replaceState(null, "", `/access#code=${code}`);
    const input = renderForm({ turnstile: false });

    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/access");
    expect(input.value).toBe(code);
    expect(submit).toHaveBeenCalledOnce();
  });

  it("submits at once when Turnstile's token is already there", () => {
    history.replaceState(null, "", `/access#code=${code}`);
    renderForm({ turnstile: true, token: "solved" });

    expect(submit).toHaveBeenCalledOnce();
  });

  it("waits for Turnstile's callback when there's no token yet, then submits once", () => {
    history.replaceState(null, "", `/access#code=${code}`);
    renderForm({ turnstile: true, token: "" });

    expect(window.location.hash).toBe("");
    expect(submit).not.toHaveBeenCalled();
    window[turnstileCallback]?.();
    window[turnstileCallback]?.();
    expect(submit).toHaveBeenCalledOnce();
  });
});
