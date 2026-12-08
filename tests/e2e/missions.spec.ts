import { expect, test } from "@playwright/test";

import { createUser, signIn, toast } from "./helpers";

test("create, edit and delete a mission", async ({ page }) => {
  await signIn(page, await createUser("Eva"));
  await page.goto("/misiones");

  await page.getByRole("button", { name: "Nueva misión" }).click();
  const form = page.getByRole("dialog", { name: "Nueva misión" });
  await form.getByRole("button", { name: "Crear misión" }).click();
  await expect(form.getByLabel("Título")).toHaveAttribute("aria-invalid", "true");
  await form.getByLabel("Título").fill("Regar plantas");
  await form.getByRole("button", { name: "Crear misión" }).click();
  await expect(page.getByRole("heading", { name: "Regar plantas" })).toBeVisible();

  await page.getByRole("button", { name: 'Opciones de "Regar plantas"' }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await page.getByRole("dialog").getByLabel("Título").fill("Regar el jardín");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("heading", { name: "Regar el jardín" })).toBeVisible();

  await page.getByRole("button", { name: 'Opciones de "Regar el jardín"' }).click();
  await page.getByRole("menuitem", { name: "Eliminar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByRole("heading", { name: "Regar el jardín" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Pendientes 0" })).toBeVisible();
});

test("completing a mission pays XP, levels up and shows in achievements and history", async ({ page }) => {
  // One easy mission (10 XP) away from level 2.
  await signIn(page, await createUser("Leo", { xp: 90 }));
  await page.goto("/misiones");
  await page.getByRole("button", { name: "Nueva misión" }).click();
  await page.getByRole("dialog").getByLabel("Título").fill("Leer un capítulo");
  await page.getByRole("button", { name: "Crear misión" }).click();

  await page.getByRole("checkbox", { name: 'Completar "Leer un capítulo"' }).click();
  await expect(toast(page, "¡Subiste a nivel 2!")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("Nivel 2", { exact: true })).toBeVisible();

  await page.goto("/logros");
  await expect(page.getByRole("heading", { name: "Primer paso (desbloqueado)" })).toBeVisible();
  await expect(page.getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: /Maestro de TaskQuest/ }) })).toContainText("1 / 19");

  await page.goto("/historial");
  await expect(page.getByText("Completaste “Leer un capítulo”")).toBeVisible();
  await expect(page.getByText("Subiste a nivel 2")).toBeVisible();
});
