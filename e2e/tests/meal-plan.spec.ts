import { test, expect } from "@playwright/test";
import { clientAlex } from "../stack";
import { unlock } from "./access";

test("a named Client opens a shared meal plan and ticks off its shopping list", async ({
  page,
}) => {
  expect((await page.goto("/training/fixture-meal-plan"))?.status()).toBe(404);
  await unlock(page, clientAlex);
  await page.goto("/training/fixture-meal-plan");

  await page.getByText("Oats").click();
  await expect(page.getByRole("checkbox", { name: "Oats 500 g" })).toBeChecked();

  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Oats 500 g" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Eggs 14" })).not.toBeChecked();

  await page.getByRole("button", { name: "Clear 1 ticked" }).click();
  await expect(page.getByRole("checkbox", { name: "Oats 500 g" })).not.toBeChecked();
});
