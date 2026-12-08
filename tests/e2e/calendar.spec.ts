import { expect, test } from "@playwright/test";

import { createUser, signIn } from "./helpers";

test("the calendar reopens in the last view used", async ({ page }) => {
  await signIn(page, await createUser("Cami"));
  const views = page.getByRole("navigation", { name: "Vista del calendario" });
  const current = views.locator('[aria-current="page"]');

  await page.goto("/calendario");
  await expect(current).toHaveText("Mes");
  await views.getByRole("link", { name: "Semana" }).click();
  await expect(current).toHaveText("Semana");

  await page.goto("/");
  await page.goto("/calendario");
  await expect(current).toHaveText("Semana");
  await views.getByRole("link", { name: "Mes" }).click();
  await expect(current).toHaveText("Mes");
  await page.goto("/calendario");
  await expect(current).toHaveText("Mes");
});
