/**
 * Loads /content/*.json and upserts it into the database. Idempotent.
 * Used by `npm run db:seed` (src/db/seed/index.ts) and by tests (with PGlite).
 * Relative imports only so it runs under plain `tsx` outside Next.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getTableColumns, inArray, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTable } from "drizzle-orm/pg-core";
import * as schema from "../schema";
import { flashcards, patterns, problemPatterns, problems, recognitionItems } from "../schema";
import {
  CONTENT_FILES,
  ContentValidationError,
  flashcardId,
  recognitionItemId,
  validateContent,
  type ContentBundle,
  type ContentFileName,
} from "./content-schema";

export type SeedDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export const DEFAULT_CONTENT_DIR = path.resolve(process.cwd(), "content");

/** Reads and validates all content files from `dir` (default ./content). */
export async function loadContent(dir: string = DEFAULT_CONTENT_DIR): Promise<ContentBundle> {
  const raw = {} as Record<ContentFileName, unknown>;
  const issues: string[] = [];
  for (const name of CONTENT_FILES) {
    const file = path.join(dir, `${name}.json`);
    try {
      raw[name] = JSON.parse(await readFile(file, "utf8"));
    } catch (err) {
      issues.push(`content/${name}.json: ${(err as Error).message}`);
    }
  }
  if (issues.length) throw new ContentValidationError(issues);
  return validateContent(raw);
}

/** `SET col = excluded.col` for every column except the conflict target / id. */
function excludedSet<T extends PgTable>(table: T, skip: string[]): Record<string, SQL> {
  const set: Record<string, SQL> = {};
  for (const [key, col] of Object.entries(getTableColumns(table))) {
    if (skip.includes(key)) continue;
    set[key] = sql.raw(`excluded."${col.name}"`);
  }
  return set;
}

export type SeedCounts = {
  patterns: number;
  problems: number;
  problemPatterns: number;
  flashcards: number;
  recognitionItems: number;
};

/**
 * Upserts content in dependency order inside one transaction:
 * patterns (by slug) -> problems (by slug) -> problem_patterns (replaced per seeded problem)
 * -> flashcards and recognition_items (by deterministic id). Never deletes content rows.
 */
export async function seedContent(db: SeedDb, content: ContentBundle): Promise<SeedCounts> {
  return db.transaction(async (tx) => {
    const patternIds = new Map<string, string>();
    if (content.patterns.length) {
      const rows = await tx
        .insert(patterns)
        .values(content.patterns)
        .onConflictDoUpdate({ target: patterns.slug, set: excludedSet(patterns, ["id", "slug"]) })
        .returning({ id: patterns.id, slug: patterns.slug });
      for (const r of rows) patternIds.set(r.slug, r.id);
    }

    const problemIds = new Map<string, string>();
    if (content.problems.length) {
      const rows = await tx
        .insert(problems)
        .values(
          content.problems.map((p) => ({
            slug: p.slug,
            title: p.title,
            url: p.url,
            difficulty: p.difficulty,
            lists: p.lists,
            summary: p.summary,
          })),
        )
        .onConflictDoUpdate({ target: problems.slug, set: excludedSet(problems, ["id", "slug"]) })
        .returning({ id: problems.id, slug: problems.slug });
      for (const r of rows) problemIds.set(r.slug, r.id);
    }

    const links = content.problems.flatMap((p) =>
      [...new Set(p.patterns)].map((slug) => ({ problemId: problemIds.get(p.slug)!, patternId: patternIds.get(slug)! })),
    );
    if (problemIds.size) {
      await tx.delete(problemPatterns).where(inArray(problemPatterns.problemId, [...problemIds.values()]));
    }
    if (links.length) await tx.insert(problemPatterns).values(links);

    if (content.flashcards.length) {
      await tx
        .insert(flashcards)
        .values(
          content.flashcards.map((f) => ({
            id: flashcardId(f.key),
            deck: f.deck,
            language: f.language,
            front: f.front,
            back: f.back,
            patternId: f.pattern ? patternIds.get(f.pattern)! : null,
            createdBy: null,
          })),
        )
        .onConflictDoUpdate({ target: flashcards.id, set: excludedSet(flashcards, ["id"]) });
    }

    if (content.recognition.length) {
      await tx
        .insert(recognitionItems)
        .values(
          content.recognition.map((r) => ({
            id: recognitionItemId(r.key),
            summary: r.summary,
            answerPatternId: patternIds.get(r.pattern)!,
            answerDataStructure: r.dataStructure,
            answerComplexity: r.complexity,
            problemId: r.problem ? problemIds.get(r.problem)! : null,
          })),
        )
        .onConflictDoUpdate({ target: recognitionItems.id, set: excludedSet(recognitionItems, ["id"]) });
    }

    return {
      patterns: patternIds.size,
      problems: problemIds.size,
      problemPatterns: links.length,
      flashcards: content.flashcards.length,
      recognitionItems: content.recognition.length,
    };
  });
}
