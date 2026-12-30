import {
  Marked,
  marked,
  type MarkedExtension,
  type Token,
  type TokenizerAndRendererExtension,
  type Tokens,
} from "marked";
import { parseAmount, scaledAmount } from "./recipe";

/** Whether a Post body has a task list ("- [ ] eggs"), which TaskListTicks makes tickable. */
export function hasTaskList(markdown: string): boolean {
  let found = false;
  marked.walkTokens(marked.lexer(markdown), (token) => {
    if (token.type === "list_item" && token.task) found = true;
  });
  return found;
}

/** A Post needs this many H2s before it gets a contents list; fewer are short enough to scan. */
export const MIN_CONTENTS_SECTIONS = 4;

/** A section heading in a Post body (H2 or H3), with the id its anchor uses. */
export interface PostHeading {
  level: 2 | 3;
  id: string;
  text: string;
}

const unescapeHtml = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

/** A heading's text without its inline markup: `**Bold** `code`` reads "Bold code". */
function plainText(tokens: Token[]): string {
  return tokens
    .map((token) => {
      if ("tokens" in token && token.tokens) return plainText(token.tokens);
      if (token.type === "amount") return token.raw;
      return unescapeHtml("text" in token ? String(token.text) : token.raw);
    })
    .join("");
}

/** Lowercase, hyphenated, ASCII: "Why seams?" becomes "why-seams". */
export function slugify(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

/** Slugs for one Post's headings, in order: a repeat gets "-2", "-3" and so on. */
function createSlugger() {
  const used = new Set<string>();
  return (text: string) => {
    const base = slugify(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  };
}

const isSectionHeading = (token: Token): token is Tokens.Heading =>
  token.type === "heading" && (token.depth === 2 || token.depth === 3);

/**
 * Gives every H2 and H3 an id and a link to it. Each Marked instance builds its own, because the
 * slugger is per parse: it restarts in `preprocess`, so repeats are only de-duplicated within one Post.
 */
export function createHeadingExtension(): MarkedExtension {
  let slug = createSlugger();
  return {
    hooks: {
      preprocess(markdown) {
        slug = createSlugger();
        return markdown;
      },
    },
    renderer: {
      // A task's box is labelled by its text, so the whole line ticks it. Disabled until TaskListTicks takes over.
      listitem(item) {
        if (!item.task) return false;
        const box = `<input type="checkbox" disabled=""${item.checked ? ' checked=""' : ""}>`;
        return `<li class="task"><label>${box} <span>${this.parser.parse(item.tokens, false)}</span></label></li>\n`;
      },
      heading(token) {
        const inner = this.parser.parseInline(token.tokens);
        if (token.depth !== 2 && token.depth !== 3) {
          return `<h${token.depth}>${inner}</h${token.depth}>\n`;
        }
        const id = slug(plainText(token.tokens));
        return (
          `<h${token.depth} id="${id}">${inner}` +
          `<a class="heading-anchor" href="#${id}" aria-label="Link to this section">#</a>` +
          `</h${token.depth}>\n`
        );
      },
    },
  };
}
/**
 * Configure marked options
 */
marked.setOptions({
  gfm: true, // GitHub Flavored Markdown
  breaks: true, // Convert \n to <br>
});
marked.use(createHeadingExtension());

/**
 * The H2s and H3s of a Post body, in order, with the ids `markdownToHtml` gives them. Both walk the
 * headings in document order through the same slugger, so the contents list can't drift from the HTML.
 */
export function markdownHeadings(markdown: string): PostHeading[] {
  if (!markdown) return [];
  const slug = createSlugger();
  const headings: PostHeading[] = [];
  marked.walkTokens(marked.lexer(markdown), (token) => {
    if (!isSectionHeading(token)) return;
    const text = plainText(token.tokens);
    headings.push({ level: token.depth as 2 | 3, id: slug(text), text });
  });
  return headings;
}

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

const recipeMarked = new Marked(
  { gfm: true, breaks: true },
  { extensions: [amounts] },
  createHeadingExtension()
);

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
