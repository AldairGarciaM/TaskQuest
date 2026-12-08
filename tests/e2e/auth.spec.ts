import { expect, test } from "@playwright/test";

import { createUser, fillLogin, PASSWORD } from "./helpers";

test("sign up, sign out and sign back in with the username", async ({ page }) => {
  const username = `nueva_${Date.now().toString(36)}`;
  await page.goto("/auth/register");
  await page.getByLabel("Nombre", { exact: true }).fill("Nueva");
  await page.getByLabel("Apellidos").fill("Persona");
  await page.getByLabel("Nombre de usuario").fill(username);
  await page.getByLabel("Correo", { exact: true }).fill(`${username}@taskquest.test`);
  await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Comenzar aventura" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText("Nivel 1", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await fillLogin(page, username);
  await expect(page).toHaveURL("/");
});

test("a protected page asks to sign in, rejects a wrong password and then returns there", async ({ page }) => {
  const user = await createUser("Ana");
  await page.goto("/logros");
  await expect(page).toHaveURL(/\/auth\/login\?callbackUrl=%2Flogros/);

  await fillLogin(page, user.email, "Incorrecta123");
  await expect(page.getByText("Usuario, correo o contraseña incorrectos.")).toBeVisible();

  await fillLogin(page, user.email);
  await expect(page).toHaveURL("/logros");
  await expect(page.getByRole("heading", { name: "Logros", level: 1 })).toBeVisible();
});
