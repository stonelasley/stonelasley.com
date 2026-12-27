import type { Ingredient, Macros } from "./api";

// Fractions cooks actually measure in, matched within a small tolerance so 0.33 reads as ⅓.
const fractions: [number, string][] = [
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [1 / 2, "½"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
];

export function formatQuantity(quantity: number): string {
  const whole = Math.floor(quantity);
  const rest = quantity - whole;
  if (rest < 0.005) return String(whole);
  const fraction = fractions.find(([value]) => Math.abs(rest - value) < 0.01);
  if (!fraction) return String(quantity);
  return whole === 0 ? fraction[1] : `${whole}${fraction[1]}`;
}

/** "1 scoop whey (vanilla)": the line a cook shops from. */
export function ingredientText(ingredient: Ingredient, { markOptional = false } = {}): string {
  const parts = [
    ingredient.quantity != null ? formatQuantity(ingredient.quantity) : null,
    ingredient.unit !== "each" ? ingredient.unit : null,
    ingredient.name,
  ].filter(Boolean);
  let text = parts.join(" ");
  if (ingredient.note) text += ` (${scaleAmounts(ingredient.note, 1)})`;
  if (markOptional && ingredient.optional) text += " (optional)";
  return text;
}

const GRAMS = new Set(["g", "gram", "grams"]);
const GRAMS_PER_OUNCE = 28.349523125;

/** Metric shows weights as recipes are written, in grams; imperial converts them to ounces and pounds. */
export type Units = "metric" | "imperial";

/**
 * An ingredient's quantity at a batch scale, the way a cook reads it off the scale or the cup: grams as "g", whole
 * from 10 g up and to one decimal below; other units in cook's fractions; "each" as a bare count. Empty when the
 * ingredient has no quantity ("to taste"). In imperial, grams are scaled first and then converted, so they round once.
 */
export function scaledQuantity(
  ingredient: Ingredient,
  factor: number,
  units: Units = "metric"
): string {
  if (ingredient.quantity == null) return "";
  const value = ingredient.quantity * factor;
  if (ingredient.unit && GRAMS.has(ingredient.unit)) {
    return units === "imperial" ? ounces(value) : grams(value);
  }
  const amount = formatQuantity(Math.round(value * 100) / 100);
  return ingredient.unit && ingredient.unit !== "each" ? `${amount} ${ingredient.unit}` : amount;
}

// Whole numbers, the way the Recipe's structured data rounds them.
export function macrosLabel(macros: Macros): string {
  return `${Math.round(macros.kcal)} kcal · ${Math.round(macros.protein)} g protein`;
}

// Whole from 10 g up, one decimal below, and never 0 for a positive amount.
function grams(value: number): string {
  const shown = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${shown || Number(value.toPrecision(1))} g`;
}

// To the nearest ¼ oz, in pounds and ounces from 1 lb up. Under ¼ oz no ounce reading is honest (0.1 oz is 2.8 g, and
// a pinch of salt rounds to 0), so small amounts stay in grams.
function ounces(gramsValue: number): string {
  const value = gramsValue / GRAMS_PER_OUNCE;
  if (value < 0.25) return grams(gramsValue);
  const quarters = Math.round(value * 4) / 4;
  const pounds = Math.floor(quarters / 16);
  const rest = quarters - pounds * 16;
  if (pounds === 0) return `${formatQuantity(rest)} oz`;
  return rest === 0 ? `${pounds} lb` : `${pounds} lb ${formatQuantity(rest)} oz`;
}

/**
 * A number the author marked as scaling with the batch, by wrapping it and its unit in braces in a Recipe's notes or
 * body: "{60 g}", "{3 full sheets}", "{6}", "{1–2 tbsp}". `to` is the top of a range.
 */
export interface Amount {
  value: number;
  to: number | null;
  unit: string;
}

// Repeats Amounts' grammar in api/src/Domain/Posts/Amounts.cs, which fails ingest on braces that don't parse: change
// both together. A number is a fraction (1/8), a whole with a vulgar fraction (1½, ½), or a decimal.
const NUMBER = String.raw`\d+/\d+|\d*[¼½¾⅓⅔⅛⅜⅝⅞]|\d+(?:\.\d+)?`;
const AMOUNT = new RegExp(String.raw`^\s*(${NUMBER})(?:\s*[–-]\s*(${NUMBER}))?(?:\s*(\S.*?))?\s*$`);
const BRACED = /\{([^{}\n]+)\}/g;
const VULGAR: Record<string, number> = {
  "¼": 1 / 4,
  "½": 1 / 2,
  "¾": 3 / 4,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

function numberOf(text: string): number {
  const [top, bottom] = text.split("/");
  if (bottom !== undefined) return Number(top) / Number(bottom);
  const vulgar = VULGAR[text.at(-1)!];
  return vulgar === undefined ? Number(text) : Number(text.slice(0, -1) || 0) + vulgar;
}

/** The amount inside a pair of braces, or null when it isn't one. */
export function parseAmount(text: string): Amount | null {
  const match = AMOUNT.exec(text);
  if (!match) return null;
  const value = numberOf(match[1]);
  const to = match[2] === undefined ? null : numberOf(match[2]);
  const valid = (n: number) => Number.isFinite(n) && n > 0;
  if (!valid(value) || (to !== null && (!valid(to) || to <= value))) return null;
  return { value, to, unit: match[3] ?? "" };
}

/** An amount at a batch scale, by the ingredient table's rules, with its unit agreeing: "1 sheet", "1½ sheets". */
export function scaledAmount(amount: Amount, factor: number, units: Units = "metric"): string {
  const unit = agree(
    amount.unit,
    (amount.to ?? amount.value) > 1,
    (amount.to ?? amount.value) * factor > 1
  );
  const at = (value: number) =>
    scaledQuantity(
      { quantity: value, unit: unit || null, name: "", note: null, optional: false },
      factor,
      units
    );
  const low = at(amount.value);
  if (amount.to === null) return low;
  const high = at(amount.to);
  // "2 tbsp" to "4 tbsp" reads as "2–4 tbsp".
  const [lowNumber, lowUnit] = splitUnit(low);
  const [highNumber, highUnit] = splitUnit(high);
  return lowUnit === highUnit ? `${lowNumber}–${highNumber}${highUnit}` : `${low}–${high}`;
}

function splitUnit(shown: string): [string, string] {
  const space = shown.indexOf(" ");
  return space < 0 ? [shown, ""] : [shown.slice(0, space), shown.slice(space)];
}

// Units that never take a plural: the ones cooks abbreviate, and "each".
const ABBREVIATIONS = new Set([
  "each",
  "g",
  "gram",
  "grams",
  "kg",
  "mg",
  "ml",
  "l",
  "oz",
  "lb",
  "lbs",
  "tsp",
  "tbsp",
  "cm",
  "mm",
  "in",
  "qt",
  "pt",
  "gal",
]);

// The unit's last word, made plural or singular when scaling moves the amount across 1.
function agree(unit: string, wasPlural: boolean, plural: boolean): string {
  const match = /^(.*?)([A-Za-z]+)$/.exec(unit);
  if (!match || wasPlural === plural || ABBREVIATIONS.has(match[2].toLowerCase())) return unit;
  const [, head, word] = match;
  if (plural) return head + word + (/(s|x|z|ch|sh)$/.test(word) ? "es" : "s");
  if (/(ch|sh|x|ss)es$/.test(word)) return head + word.slice(0, -2);
  return /[^s]s$/.test(word) ? head + word.slice(0, -1) : unit;
}

/** A text with each braced amount at a batch scale. Braces that don't hold an amount are left as written. */
export function scaleAmounts(text: string, factor: number, units: Units = "metric"): string {
  return text.replace(BRACED, (whole, inner: string) => {
    const amount = parseAmount(inner);
    return amount ? scaledAmount(amount, factor, units) : whole;
  });
}

/** "32 min", "2 hr", "2 hr 32 min". */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}
