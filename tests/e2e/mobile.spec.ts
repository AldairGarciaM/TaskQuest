import { expect, test } from "@playwright/test";

import { createOrganization, createUser, signIn } from "./helpers";

test("the menu navigates and no page scrolls sideways", { tag: "@mobile" }, async ({ page }) => {
  test.slow();
  const user = await createUser("Pía");
  const board = `/organizaciones/${await createOrganization("Equipo con un nombre bastante largo", user)}`;
  await signIn(page, user);

  await page.getByRole("button", { name: "Abrir menú" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Misiones" }).click();
  await expect(page).toHaveURL("/misiones");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const paths = [
    "/", "/misiones", "/logros", "/organizaciones", board, `${board}/miembros`, `${board}/estadisticas`,
    "/calendario?vista=mes", "/calendario?vista=semana", "/estadisticas", "/historial", "/configuracion",
  ];
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    // The page scrolls inside <main>, so check every ancestor-level container, not just the document.
    const overflow = await page.evaluate(() =>
      [document.documentElement, document.querySelector("main")!].map((el) => el.scrollWidth - el.clientWidth),
    );
    expect.soft(Math.max(...overflow), `${path} overflows horizontally`).toBeLessThanOrEqual(1);
  }
});
