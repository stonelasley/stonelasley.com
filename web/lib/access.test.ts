// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { accessLinkScript } from "./access";

const code = "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01";
const run = (url: string) => {
  history.replaceState(null, "", url);
  new Function(accessLinkScript)();
};

afterEach(() => {
  delete window.__accessLinkCode;
  delete window.__accessInvite;
  history.replaceState(null, "", "/");
});

describe("accessLinkScript", () => {
  it("moves an emailed link's code out of the URL on /access", () => {
    run(`/access#code=${code}`);

    expect(window.__accessLinkCode).toBe(code);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/access");
  });

  it("moves an invite link's token out of the URL on /access/setup", () => {
    run(`/access/setup#invite=${code}`);

    expect(window.__accessInvite).toBe(code);
    expect(window.__accessLinkCode).toBeUndefined();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/access/setup");
  });

  it("keeps the query string", () => {
    run(`/access?from=email#code=${code}`);

    expect(window.location.search).toBe("?from=email");
    expect(window.location.hash).toBe("");
  });

  it("leaves other pages alone", () => {
    run(`/training#code=${code}`);

    expect(window.__accessLinkCode).toBeUndefined();
    expect(window.location.hash).toBe(`#code=${code}`);
  });

  it("leaves a fragment without a code alone", () => {
    run("/access#top");

    expect(window.__accessLinkCode).toBeUndefined();
    expect(window.location.hash).toBe("#top");
  });
});
