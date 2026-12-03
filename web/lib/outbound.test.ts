// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { outboundLink } from "./outbound";

const site = "stonelasley.com";

function link(html: string): HTMLAnchorElement {
  document.body.innerHTML = html;
  return document.querySelector("a")!;
}

describe("outboundLink", () => {
  it("ignores internal links", () => {
    expect(outboundLink(link('<a href="https://stonelasley.com/recipes">R</a>'), site)).toBeNull();
    expect(outboundLink(link('<a href="/recipes">R</a>'), "localhost")).toBeNull();
  });

  it("ignores mailto and tel", () => {
    expect(outboundLink(link('<a href="mailto:a@b.c">Mail</a>'), site)).toBeNull();
    expect(outboundLink(link('<a href="tel:123">Call</a>'), site)).toBeNull();
  });

  it("describes an external link with its location", () => {
    const a = link(
      '<nav data-analytics-location="social_nav"><a href="https://github.com/x"> GitHub </a></nav>'
    );
    expect(outboundLink(a, site)).toEqual({
      url: "https://github.com/x",
      domain: "github.com",
      text: "GitHub",
      location: "social_nav",
    });
  });

  it("counts subdomains as outbound", () => {
    expect(outboundLink(link('<a href="https://cdn.stonelasley.com/a">A</a>'), site)?.domain).toBe(
      "cdn.stonelasley.com"
    );
  });

  it("falls back to aria-label, then an image's alt", () => {
    expect(
      outboundLink(link('<a href="https://x.com" aria-label="X profile"></a>'), site)?.text
    ).toBe("X profile");
    expect(
      outboundLink(link('<a href="https://instagram.com/p/1"><img alt="Oats"></a>'), site)?.text
    ).toBe("Oats");
  });

  it("truncates long text to 100 characters", () => {
    const a = link(`<a href="https://x.com">${"a".repeat(150)}</a>`);
    expect(outboundLink(a, site)?.text).toHaveLength(100);
  });

  it("sends only the destination's origin from a Private Post", () => {
    const a = link(
      '<div data-analytics-location="post_body" data-analytics-private><a href="https://docs.google.com/spreadsheets/d/secret?usp=sharing">Alex check-in sheet</a></div>'
    );
    expect(outboundLink(a, site)).toEqual({
      url: "https://docs.google.com",
      domain: "docs.google.com",
      text: "",
      location: "post_body",
    });
  });

  it("uses other when no location is marked", () => {
    expect(outboundLink(link('<a href="https://x.com">X</a>'), site)?.location).toBe("other");
  });
});
