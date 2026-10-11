/**
 * Shared Drizzle client. Import `db` from "@/db" in server code only.
 *
 * Uses the Supabase transaction pooler (DATABASE_URL, port 6543). The connection setup (prepare:
 * false, a small pool, timeouts and an in-flight limit that stops queries hanging under bursts)
 * lives in ./client.ts; see the comment there.
 */
import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import { createSql, type Sql } from "./client";
import * as schema from "./schema";

declare global {
  var __mnemoSql: Sql | undefined;
}

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return createSql(url);
}

// One client per process, reused across hot reloads in dev.
const client = globalThis.__mnemoSql ?? createClient();
if (process.env.NODE_ENV !== "production") globalThis.__mnemoSql = client;

export const db = drizzle(client, { schema });
export type DB = typeof db;
export { schema };
