import { expect, test } from "@playwright/test";

import { createUser, signIn, toast } from "./helpers";

test("a team task goes from the pool to approval between two people, live", async ({ browser }) => {
  test.slow();
  const [owner, member] = [await createUser("Olga"), await createUser("Mario")];
  const ownerPage = await (await browser.newContext()).newPage();
  const memberPage = await (await browser.newContext()).newPage();
  await signIn(ownerPage, owner);
  await signIn(memberPage, member);

  // The owner creates the organization and shares its code.
  await ownerPage.goto("/organizaciones");
  await ownerPage.getByLabel("Nombre de la organización").fill("Equipo Dragón");
  await ownerPage.getByRole("button", { name: "Crear", exact: true }).click();
  await expect(ownerPage.getByRole("heading", { name: "Equipo Dragón", level: 1 })).toBeVisible();
  const board = new URL(ownerPage.url()).pathname;
  await ownerPage.goto(`${board}/miembros`);
  await ownerPage.getByRole("button", { name: "Activar código" }).click();
  const code = (await ownerPage.getByLabel("Código para unirse").textContent())!;

  await memberPage.goto("/organizaciones");
  await memberPage.getByLabel("Código de la organización").fill(code);
  await memberPage.getByRole("button", { name: "Unirse" }).click();
  await expect(memberPage).toHaveURL(board);

  // The owner adds an open task; the member takes it and hands it in.
  await ownerPage.goto(board);
  await ownerPage.getByRole("button", { name: "Nueva tarea" }).click();
  const form = ownerPage.getByRole("dialog", { name: "Nueva tarea" });
  await form.getByLabel("Título").fill("Diseñar el escudo");
  await form.getByText("Difícil").click();
  await form.getByRole("button", { name: "Crear tarea" }).click();
  await expect(ownerPage.getByRole("heading", { name: "Diseñar el escudo" })).toBeVisible();

  await memberPage.reload();
  await memberPage.getByRole("button", { name: "Tomar" }).click();
  await memberPage.getByRole("button", { name: "Enviar a revisión" }).click();
  const reviewer = memberPage.getByRole("alertdialog", { name: "¿Quién la revisa?" });
  await expect(reviewer.getByRole("radio", { name: /Olga/ })).toBeChecked();
  await reviewer.getByRole("button", { name: "Enviar a revisión" }).click();
  await expect(toast(memberPage, "Enviada a Olga")).toBeVisible();

  // Both find out without reloading.
  await expect(toast(ownerPage, "Tarea para revisar")).toBeVisible({ timeout: 15_000 });
  await expect(ownerPage.getByRole("button", { name: "Notificaciones (1 sin leer)" })).toBeVisible();
  await ownerPage.goto(board);
  await ownerPage.getByRole("button", { name: /^En revisión/ }).click();
  await ownerPage.getByRole("button", { name: "Aprobar" }).click();
  await expect(toast(memberPage, "¡Tarea aprobada! +50 XP")).toBeVisible({ timeout: 15_000 });

  // Statistics are for managers only.
  await ownerPage.getByRole("link", { name: "Estadísticas" }).last().click();
  await expect(ownerPage).toHaveURL(`${board}/estadisticas`);
  await expect(ownerPage.getByRole("row", { name: /Mario Prueba/ })).toContainText("50");
  await memberPage.goto(`${board}/estadisticas`);
  await expect(memberPage).toHaveURL(board);

  await ownerPage.context().close();
  await memberPage.context().close();
});
