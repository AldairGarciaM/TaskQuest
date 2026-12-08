import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { hash } from "bcryptjs";
import { Client } from "pg";

import { getE2eDatabaseUrl } from "./env";

export const PASSWORD = "Secreta123";

export interface TestUser {
  id: string;
  firstName: string;
  username: string;
  email: string;
}

async function query(sql: string, values: unknown[]) {
  const client = new Client({ connectionString: getE2eDatabaseUrl() });
  await client.connect();
  try {
    return await client.query(sql, values);
  } finally {
    await client.end();
  }
}

/** Creates an account straight in the database: only the sign-up test goes through the form. */
export async function createUser(firstName: string, { xp = 0 }: { xp?: number } = {}): Promise<TestUser> {
  const id = randomUUID();
  const username = `${firstName.toLowerCase()}_${id.slice(0, 8)}`;
  const email = `${username}@taskquest.test`;
  await query(
    `INSERT INTO "User" ("id", "firstName", "lastName", "username", "email", "passwordHash", "xp", "updatedAt")
     VALUES ($1, $2, 'Prueba', $3, $4, $5, $6, now())`,
    [id, firstName, username, email, await hash(PASSWORD, 4), xp],
  );
  return { id, firstName, username, email };
}

/** Creates an organization owned by `owner` and returns its slug. */
export async function createOrganization(name: string, owner: TestUser): Promise<string> {
  const id = randomUUID();
  const slug = `equipo-${id.slice(0, 8)}`;
  await query(`INSERT INTO "Organization" ("id", "name", "slug", "updatedAt") VALUES ($1, $2, $3, now())`, [id, name, slug]);
  await query(`INSERT INTO "Membership" ("id", "role", "organizationId", "userId") VALUES ($1, 'OWNER', $2, $3)`, [
    randomUUID(),
    id,
    owner.id,
  ]);
  return slug;
}

export async function fillLogin(page: Page, identifier: string, password = PASSWORD) {
  await page.getByLabel("Correo o usuario").fill(identifier);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
}

export async function signIn(page: Page, user: TestUser) {
  await page.goto("/auth/login");
  await fillLogin(page, user.email);
  await expect(page).toHaveURL("/");
}

/** A toast (Sonner renders each one as a list item). */
export function toast(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}
