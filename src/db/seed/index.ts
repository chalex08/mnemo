/**
 * `npm run db:seed` — validates /content/*.json and upserts patterns, problems, flashcards and
 * recognition items. Safe to re-run (idempotent). Requires DATABASE_URL and applied migrations.
 */
import { createScriptDb } from "./client";
import { ContentValidationError } from "./content-schema";
import { loadContent, seedContent } from "./content";

async function main() {
  const content = await loadContent();
  const { db, close } = createScriptDb();
  try {
    const counts = await seedContent(db, content);
    console.log("Seeded content:");
    console.table(counts);
  } finally {
    await close();
  }
}

main().catch((err) => {
  if (err instanceof ContentValidationError) console.error(err.message);
  else console.error(err);
  process.exit(1);
});
