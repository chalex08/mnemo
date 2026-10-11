/**
 * Standalone Drizzle client for CLI scripts run with tsx (no "server-only", no Next).
 * Loads DATABASE_URL from .env.local, then .env.
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { createSql } from "../client";
import * as schema from "../schema";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export function createScriptDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (add it to .env.local)");
  // Same connection setup as the app (src/db/client.ts); one connection is enough for a script.
  const client = createSql(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema });
  return { db, close: () => client.end({ timeout: 5 }) };
}
