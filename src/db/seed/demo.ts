/**
 * `npm run db:seed:demo` — adds two fake, already-onboarded friends (demo1@mnemo.local,
 * demo2@mnemo.local) with attempts, drills, review items, study sessions and feed events.
 * Idempotent. Seeded users are friends only with each other, never with real profiles.
 *
 * If TEST_ADMIN_EMAIL and TEST_MEMBER_EMAIL are set, it also gives those (manually created,
 * password-enabled) Supabase auth users onboarded profiles test_admin / test_member, makes
 * them friends and adds a little history, for Playwright's loginAs().
 *
 *   npm run db:seed:demo                       # local Postgres only
 *   ALLOW_DEMO_SEED=1 npm run db:seed:demo     # required for a remote (e.g. Supabase) dev database ("true" also works)
 *   npm run db:unseed:demo                     # delete the demo users + test profiles and all their data
 *                                              # (same as: npm run db:seed:demo -- --remove)
 *
 * Never runs with NODE_ENV=production. Run `npm run db:seed` first so there is content.
 */
import { createScriptDb } from "./client";
import { demoSeedBlockReason, removeDemo, seedDemo, testUserEmailsFromEnv } from "./demo-data";

async function main() {
  // client.ts loads .env.local/.env on import, so DATABASE_URL is available here.
  const blocked = demoSeedBlockReason(process.env);
  if (blocked) {
    console.error(`Refusing to run the demo seed: ${blocked}`);
    process.exit(1);
  }
  const testUsers = testUserEmailsFromEnv(process.env) ?? undefined;
  if (!testUsers) console.warn("TEST_ADMIN_EMAIL / TEST_MEMBER_EMAIL not set — skipping the Playwright test users.");
  const { db, close } = createScriptDb();
  try {
    if (process.argv.includes("--remove")) {
      const { demoUsers, testProfiles } = await removeDemo(db, { testUsers });
      console.log(`Removed ${demoUsers} demo user(s) and ${testProfiles} test profile(s), with their data.`);
    } else {
      const counts = await seedDemo(db, { testUsers });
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
