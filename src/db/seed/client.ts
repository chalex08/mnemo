/**
 * Standalone Drizzle client for CLI scripts run with tsx (no "server-only", no Next).
 * Loads DATABASE_URL from .env.local, then .env.
 */
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../schema";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export function createScriptDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (add it to .env.local)");
  // prepare:false — required by the Supabase transaction pooler.
  const client = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema });
  return { db, close: () => client.end({ timeout: 5 }) };
}
