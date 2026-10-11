/**
 * Shared Drizzle client. Import `db` from "@/db" in server code only.
 *
 * Uses the Supabase transaction pooler (DATABASE_URL, port 6543), which does
 * not support prepared statements — hence `prepare: false`.
 */
import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

declare global {
  var __mnemoSql: ReturnType<typeof postgres> | undefined;
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Small pool: serverless functions each hold their own connections.
  return postgres(url, { prepare: false, max: 5 });
}

// Reuse the connection across hot reloads in dev.
const client = globalThis.__mnemoSql ?? createClient();
if (process.env.NODE_ENV !== "production") globalThis.__mnemoSql = client;

export const db = drizzle(client, { schema });
export type DB = typeof db;
export { schema };
