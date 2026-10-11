/**
 * drizzle-kit configuration.
 *
 * - `npm run db:generate` diffs src/db/schema.ts against ./drizzle and writes a new SQL migration (offline).
 * - `npm run db:migrate` applies pending migrations to the database.
 *
 * Connection: MIGRATION_DATABASE_URL if set, otherwise DATABASE_URL. Env is loaded from
 * .env.local first, then .env (values already present in the environment win).
 *
 * The Supabase transaction pooler (port 6543) works for small migrations, but the session
 * pooler (port 5432 on the pooler host) or the direct connection is more robust for DDL —
 * set MIGRATION_DATABASE_URL to one of those if a migration ever misbehaves.
 *
 * `schemaFilter: ["public"]` keeps drizzle-kit away from Supabase's own `auth` schema:
 * `auth.users` is declared in schema.ts only so foreign keys can reference it.
 */
import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL || "";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public"],
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
