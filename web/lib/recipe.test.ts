import { describe, expect, it } from "vitest";
import {
  formatMinutes,
  formatQuantity,
  ingredientText,
  macrosLabel,
  parseAmount,
  scaleAmounts,
  scaledAmount,
  scaledQuantity,
} from "./recipe";

describe("macrosLabel", () => {
  it("shows calories and protein per serving as whole numbers", () => {
    expect(macrosLabel({ kcal: 289.6, protein: 29.5, carbs: 27, fat: 4.2 })).toBe(
      "290 kcal · 30 g protein"
    );
  });
});

describe("formatQuantity", () => {
  it.each([
    [2, "2"],
    [0.5, "½"],
    [1.5, "1½"],
    [0.25, "¼"],
    [0.75, "¾"],
    [0.33, "⅓"],
    [0.333, "⅓"],
    [0.67, "⅔"],
    [0.125, "⅛"],
    [0.13, "⅛"],
    [2.25, "2¼"],
    [1.2, "1.2"],
    [80, "80"],
  ])("shows %s as %s", (quantity, shown) => {
    expect(formatQuantity(quantity)).toBe(shown);
  });
});

describe("ingredientText", () => {
  it("joins quantity, unit and name", () => {
    expect(
      ingredientText({ quantity: 80, unit: "g", name: "rolled oats", note: null, optional: false })
    ).toBe("80 g rolled oats");
  });

  it("reads a note's amounts at one batch, without their braces", () => {
    expect(
      ingredientText({
        quantity: 42,
        unit: "gram",
        name: "graham crackers",
        note: "Crust; {3 full sheets}",
        optional: false,
      })
    ).toBe("42 gram graham crackers (Crust; 3 full sheets)");
  });

  it("adds the note in brackets", () => {
    expect(
      ingredientText({ quantity: 1, unit: "scoop", name: "whey", note: "vanilla", optional: false })
    ).toBe("1 scoop whey (vanilla)");
  });

  it('counts "each" bare, as the ingredients table does', () => {
    expect(
      ingredientText({ quantity: 2, unit: "each", name: "eggs", note: null, optional: false })
    ).toBe("2 eggs");
  });

  it("leaves out a missing quantity and unit", () => {
    expect(
      ingredientText({ quantity: null, unit: null, name: "salt", note: null, optional: false })
    ).toBe("salt");
  });

  it("can mark an ingredient optional", () => {
    expect(
      ingredientText(
        { quantity: null, unit: null, name: "cinnamon", note: null, optional: true },
        { markOptional: true }
      )
    ).toBe("cinnamon (optional)");
  });
});

describe("scaledQuantity", () => {
  const ingredient = (quantity: number | null, unit: string | null) => ({
    quantity,
    unit,
    name: "x",
    note: null,
    optional: false,
  });

  it.each([
    [ingredient(80, "g"), 1, "80 g"],
    [ingredient(80, "g"), 2, "160 g"],
    [ingredient(60, "gram"), 1.5, "90 g"],
    [ingredient(13, "gram"), 0.5, "6.5 g"],
    [ingredient(3, "grams"), 0.5, "1.5 g"],
    [ingredient(14, "g"), 0.5, "7 g"],
    [ingredient(25, "g"), 0.5, "13 g"],
    [ingredient(0.5, "cup"), 1, "½ cup"],
    [ingredient(0.5, "cup"), 3, "1½ cup"],
    [ingredient(1, "scoop"), 2.5, "2½ scoop"],
    [ingredient(1, "each"), 1.5, "1½"],
    [ingredient(1, "each"), 2, "2"],
    [ingredient(0.33, "cup"), 1.5, "½ cup"],
    [ingredient(0.6, "cup"), 1.5, "0.9 cup"],
    [ingredient(null, null), 2, ""],
  ])("shows %o at ×%s as %s", (item, factor, shown) => {
    expect(scaledQuantity(item, factor)).toBe(shown);
  });
});

describe("scaledQuantity in imperial", () => {
  const ingredient = (quantity: number | null, unit: string | null) => ({
    quantity,
    unit,
    name: "x",
    note: null,
    optional: false,
  });

  it.each([
    [ingredient(28, "g"), 1, "1 oz"],
    [ingredient(100, "g"), 1, "3½ oz"],
    [ingredient(80, "gram"), 1, "2¾ oz"],
    [ingredient(454, "g"), 1, "1 lb"],
    [ingredient(453, "g"), 1, "1 lb"],
    [ingredient(567, "g"), 1, "1 lb 4 oz"],
    [ingredient(500, "grams"), 1, "1 lb 1¾ oz"],
    [ingredient(3, "g"), 1, "3 g"],
    [ingredient(7, "g"), 1, "7 g"],
    [ingredient(7.1, "g"), 1, "¼ oz"],
    [ingredient(0.7, "gram"), 1, "0.7 g"],
    [ingredient(0.8, "g"), 1, "0.8 g"],
    [ingredient(0.7, "gram"), 2, "1.4 g"],
    [ingredient(50, "g"), 1.5, "2¾ oz"],
    [ingredient(80, "g"), 2, "5¾ oz"],
    [ingredient(1, "each"), 2, "2"],
    [ingredient(0.5, "cup"), 1, "½ cup"],
    [ingredient(1, "pinch"), 1, "1 pinch"],
    [ingredient(null, null), 2, ""],
  ])("shows %o at ×%s as %s", (item, factor, shown) => {
    expect(scaledQuantity(item, factor, "imperial")).toBe(shown);
  });

  it("leaves grams alone in metric", () => {
    expect(scaledQuantity(ingredient(100, "g"), 1, "metric")).toBe("100 g");
  });
});

describe("no positive quantity reads as zero", () => {
  const quantities = [0.05, 0.1, 0.25, 0.7, 0.75, 0.8, 1, 1.4, 3, 7, 9.2, 13, 25, 227, 454];
  const factors = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];

  it.each(["g", "gram", "cup", "tsp", "each", null])("in %s", (unit) => {
    for (const units of ["metric", "imperial"] as const) {
      for (const quantity of quantities) {
        for (const factor of factors) {
          const shown = scaledQuantity(
            { quantity, unit, name: "x", note: null, optional: false },
            factor,
            units
          );
          expect(shown, `${quantity} ${unit} ×${factor} ${units}`).not.toMatch(/^0( |$)/);
        }
      }
    }
  });
});

describe("formatMinutes", () => {
  it.each([
    [0, "0 min"],
    [32, "32 min"],
    [60, "1 hr"],
    [152, "2 hr 32 min"],
    [480, "8 hr"],
  ])("shows %s as %s", (minutes, shown) => {
    expect(formatMinutes(minutes)).toBe(shown);
  });
});

describe("parseAmount", () => {
  it.each([
    ["60 g", { value: 60, to: null, unit: "g" }],
    ["6", { value: 6, to: null, unit: "" }],
    ["3 full sheets", { value: 3, to: null, unit: "full sheets" }],
    ["1.5 tbsp", { value: 1.5, to: null, unit: "tbsp" }],
    ["½ cup", { value: 0.5, to: null, unit: "cup" }],
    ["1½ tbsp", { value: 1.5, to: null, unit: "tbsp" }],
    ["1/8 tsp", { value: 0.125, to: null, unit: "tsp" }],
    ["1–2 tbsp", { value: 1, to: 2, unit: "tbsp" }],
    ["1-2 tbsp", { value: 1, to: 2, unit: "tbsp" }],
    [" 8 oz ", { value: 8, to: null, unit: "oz" }],
  ])("reads %j", (text, amount) => {
    expect(parseAmount(text)).toEqual(amount);
  });

  it.each(["abc", "", "g 60", "0", "0 g", "1/0 cup", "2–1 tbsp", "about 2 scoops"])(
    "refuses %j",
    (text) => {
      expect(parseAmount(text)).toBeNull();
    }
  );
});

describe("scaledAmount", () => {
  const amount = (text: string) => parseAmount(text)!;

  it.each([
    ["60 g", 1, "60 g"],
    ["60 gram", 2, "120 g"],
    ["6", 1.5, "9"],
    ["3 full sheets", 2, "6 full sheets"],
    ["3 full sheets", 0.5, "1½ full sheets"],
    ["1½ tbsp", 2, "3 tbsp"],
    ["¼ tsp", 0.5, "⅛ tsp"],
    ["1–2 tbsp", 2, "2–4 tbsp"],
    ["1 scoop", 2, "2 scoops"],
    ["2 sheets", 0.5, "1 sheet"],
    ["1 cup", 0.5, "½ cup"],
    ["1 pinch", 3, "3 pinches"],
    ["8 oz", 2, "16 oz"],
    ["2 tbsp", 0.5, "1 tbsp"],
    ["1 each", 2, "2"],
  ])("shows {%s} at ×%s as %s", (text, factor, shown) => {
    expect(scaledAmount(amount(text), factor)).toBe(shown);
  });

  it("converts grams in imperial, as the ingredient table does", () => {
    expect(scaledAmount(amount("60 g"), 2, "imperial")).toBe("4¼ oz");
    expect(scaledAmount(amount("10–15 g"), 1, "imperial")).toBe("¼–½ oz");
  });
});

describe("scaleAmounts", () => {
  it("rewrites each amount in a text and leaves the rest", () => {
    expect(scaleAmounts("Blend in {60 g} of whey, then make {6} mounds.", 1.5)).toBe(
      "Blend in 90 g of whey, then make 9 mounds."
    );
  });

  it("leaves braces that don't hold an amount", () => {
    expect(scaleAmounts("{not an amount} and {2 tbsp}", 2)).toBe("{not an amount} and 4 tbsp");
  });
});
