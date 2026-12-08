import "dotenv/config";

export const PORT = 3100;
export const BASE_URL = `http://localhost:${PORT}`;

/**
 * The browser tests wipe their database on every run, so they get their own: E2E_DATABASE_URL, or
 * DATABASE_URL with the database name suffixed with `_e2e_test`.
 */
export function getE2eDatabaseUrl(): string {
  const explicit = process.env.E2E_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) throw new Error("Set DATABASE_URL or E2E_DATABASE_URL to run the e2e tests.");

  const url = new URL(base);
  if (!explicit) url.pathname = `${url.pathname}_e2e_test`;

  const dbName = url.pathname.slice(1);
  if (!dbName.endsWith("_e2e_test")) {
    throw new Error(`Refusing to run e2e tests against "${dbName}": the database name must end in _e2e_test.`);
  }
  return url.toString();
}
