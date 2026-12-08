import { Client } from "pg";

import { prepareDatabase } from "../prepare-db";
import { getE2eDatabaseUrl } from "./env";

/** Starts every run from an empty, migrated database (rate limits included). */
export default async function globalSetup() {
  const url = getE2eDatabaseUrl();
  await prepareDatabase(url);

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('TRUNCATE TABLE "User", "Organization", "RateLimit" CASCADE');
  } finally {
    await client.end();
  }
}
