import { describe, expect, it } from "vitest";
import { markdownHeadings, markdownToHtml, slugify } from "./markdown";

const body = [
  "## Why seams?",
  "",
  "text",
  "",
  "### A **bold** `code` step",
  "",
  "## Details",
  "",
  "## Details",
  "",
  "#### Too deep",
  "",
  "# Top level",
  "",
  "> ## Quoted section",
].join("\n");

describe("slugify", () => {
  it("lowercases, hyphenates and drops punctuation and accents", () => {
    expect(slugify("Why seams?")).toBe("why-seams");
    expect(slugify("  Café  au   lait ")).toBe("cafe-au-lait");
  });

  it("falls back when nothing is left", () => {
    expect(slugify("???")).toBe("section");
  });
});

describe("markdownToHtml headings", () => {
  it("gives H2s and H3s a slug id and an anchor link", async () => {
    const html = await markdownToHtml(body);
    expect(html).toContain('<h2 id="why-seams">Why seams?');
    expect(html).toContain(
      '<a class="heading-anchor" href="#why-seams" aria-label="Link to this section">#</a>'
    );
    expect(html).toContain('<h3 id="a-bold-code-step">');
  });

  it("de-duplicates repeated headings within a Post, and restarts for the next", async () => {
    const html = await markdownToHtml(body);
    expect(html).toContain('<h2 id="details">');
    expect(html).toContain('<h2 id="details-2">');
    expect(await markdownToHtml("## Details")).toContain('<h2 id="details">');
  });

  it("leaves other levels without an id", async () => {
    const html = await markdownToHtml(body);
    expect(html).toContain("<h4>Too deep</h4>");
    expect(html).toContain("<h1>Top level</h1>");
  });
});

describe("markdownHeadings", () => {
  it("lists H2s and H3s in order with plain text", () => {
    expect(markdownHeadings(body)).toEqual([
      { level: 2, id: "why-seams", text: "Why seams?" },
      { level: 3, id: "a-bold-code-step", text: "A bold code step" },
      { level: 2, id: "details", text: "Details" },
      { level: 2, id: "details-2", text: "Details" },
      { level: 2, id: "quoted-section", text: "Quoted section" },
    ]);
  });

  it("uses the same ids as the rendered HTML", async () => {
    const html = await markdownToHtml(body);
    const rendered = [...html.matchAll(/<h[23] id="([^"]+)"/g)].map((m) => m[1]);
    expect(markdownHeadings(body).map((h) => h.id)).toEqual(rendered);
  });

  it("is empty for an empty body", () => {
    expect(markdownHeadings("")).toEqual([]);
  });
});
