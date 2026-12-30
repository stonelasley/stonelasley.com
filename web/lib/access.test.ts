// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { accessLinkScript } from "./access";

const token = "0123456789abcdef0123456789abcdef";
const run = (url: string) => {
  history.replaceState(null, "", url);
  new Function(accessLinkScript)();
};

afterEach(() => {
  delete window.__accessInvite;
  history.replaceState(null, "", "/");
});

describe("accessLinkScript", () => {
  it("moves an invite link's token out of the URL on /access/setup", () => {
    run(`/access/setup#invite=${token}`);

    expect(window.__accessInvite).toBe(token);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/access/setup");
  });

  it("keeps the query string", () => {
    run(`/access/setup?from=email#invite=${token}`);

    expect(window.location.search).toBe("?from=email");
    expect(window.location.hash).toBe("");
  });

  it("leaves other pages alone", () => {
    run(`/training#invite=${token}`);

    expect(window.__accessInvite).toBeUndefined();
    expect(window.location.hash).toBe(`#invite=${token}`);
  });

  it("leaves a fragment without a token alone", () => {
    run("/access/setup#top");

    expect(window.__accessInvite).toBeUndefined();
    expect(window.location.hash).toBe("#top");
  });
});
