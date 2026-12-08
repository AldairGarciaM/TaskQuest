import { prepareDatabase } from "../prepare-db";
import { getTestDatabaseUrl } from "./test-db";

export default async function setup() {
  await prepareDatabase(getTestDatabaseUrl());
}
