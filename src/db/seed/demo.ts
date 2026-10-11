/**
 * `npm run db:seed:demo` — adds two fake, already-onboarded friends (demo1@mnemo.local,
 * demo2@mnemo.local) with attempts, drills, review items, study sessions and feed events,
 * befriended with every existing profile. Idempotent.
 *
 *   npm run db:seed:demo                       # local Postgres only
 *   ALLOW_DEMO_SEED=1 npm run db:seed:demo     # required for a remote (e.g. Supabase) dev database
 *   npm run db:seed:demo -- --remove           # delete the demo users and all their data
 *
 * Never runs with NODE_ENV=production. Run `npm run db:seed` first so there is content.
 */
import { createScriptDb } from "./client";
import { demoSeedBlockReason, removeDemo, seedDemo } from "./demo-data";

async function main() {
  // client.ts loads .env.local/.env on import, so DATABASE_URL is available here.
  const blocked = demoSeedBlockReason(process.env);
  if (blocked) {
    console.error(`Refusing to run the demo seed: ${blocked}`);
    process.exit(1);
  }
  const { db, close } = createScriptDb();
  try {
    if (process.argv.includes("--remove")) {
      const n = await removeDemo(db);
      console.log(`Removed ${n} demo user(s) and their data.`);
    } else {
      const counts = await seedDemo(db);
      console.log("Demo seed complete (rows newly inserted):");
      console.table(counts);
    }
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
