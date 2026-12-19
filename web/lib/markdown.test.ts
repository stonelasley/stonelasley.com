import { describe, expect, it } from "vitest";
import { markdownToHtml } from "./markdown";

describe("markdownToHtml", () => {
  it("reads a Recipe's braced amounts as spans holding one batch", async () => {
    const html = await markdownToHtml("Blend in {60 gram} of whey and make {6} mounds.", {
      amounts: true,
    });

    expect(html).toBe(
      '<p>Blend in <span data-amount="60 gram">60 g</span> of whey and make <span data-amount="6">6</span> mounds.</p>\n'
    );
  });

  it("leaves braces that aren't amounts, and code, as written", async () => {
    const html = await markdownToHtml("Keep {this} and `{60 g}`.", { amounts: true });

    expect(html).toBe("<p>Keep {this} and <code>{60 g}</code>.</p>\n");
  });

  it("leaves braces alone outside Recipes", async () => {
    expect(await markdownToHtml("Add {60 g}.")).toBe("<p>Add {60 g}.</p>\n");
  });
});
