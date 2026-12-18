import { Marked, marked, type TokenizerAndRendererExtension } from "marked";
import { parseAmount, scaledAmount } from "./recipe";

/**
 * Configure marked options
 */
marked.setOptions({
  gfm: true, // GitHub Flavored Markdown
  breaks: true, // Convert \n to <br>
});

// A Recipe's braced amount ("{60 g}") as a span holding it at one batch in metric, so the page reads right without
// JavaScript. RecipeDetails rewrites each span's text from `data-amount` when the batch or units change.
const amounts: TokenizerAndRendererExtension = {
  name: "amount",
  level: "inline",
  start: (src) => src.indexOf("{"),
  tokenizer(src) {
    const match = /^\{([^{}\n]+)\}/.exec(src);
    if (!match || !parseAmount(match[1])) return undefined;
    return { type: "amount", raw: match[0], text: match[1] };
  },
  renderer: ({ text }) =>
    `<span data-amount="${escapeHtml(text)}">${escapeHtml(scaledAmount(parseAmount(text)!, 1))}</span>`,
};

const recipeMarked = new Marked({ gfm: true, breaks: true }, { extensions: [amounts] });

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Convert Markdown to HTML. `amounts` reads a Recipe's braced amounts as scalable spans.
 */
export async function markdownToHtml(markdown: string, { amounts = false } = {}): Promise<string> {
  if (!markdown) return "";

  try {
    const html = await (amounts ? recipeMarked : marked).parse(markdown);
    return html;
  } catch (error) {
    console.error("Error converting markdown to HTML:", error);
    return markdown; // Return original if conversion fails
  }
}
