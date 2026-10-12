/**
 * Zod schemas for the seed content files in /content. `npm run db:seed` validates every file
 * with these before writing anything, and `content.test.ts` runs the same validation in CI.
 *
 * Files (each a JSON array):
 *   content/patterns.json     PatternContent[]      natural key: slug
 *   content/problems.json     ProblemContent[]      natural key: slug; `patterns` = pattern slugs
 *   content/flashcards.json   FlashcardContent[]    stable `key` -> deterministic uuid
 *   content/recognition.json  RecognitionContent[]  stable `key` -> deterministic uuid
 *
 * Uses relative imports only so it runs under plain `tsx`.
 */
import { createHash } from "node:crypto";
import { z } from "zod";

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "must be kebab-case (a-z, 0-9, single dashes)");
const key = z
  .string()
  .regex(/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/, "must be lowercase a-z, 0-9 separated by - _ or .")
  .max(120);
const text = z.string().trim().min(1);
const textList = z.array(text).default([]);
const language = z.enum(["cpp", "python", "python2"]);

export const patternContentSchema = z.strictObject({
  slug,
  name: text,
  /** Grouping shown in the UI, e.g. "Arrays & Strings". */
  category: text,
  /** Sort order in lists (ascending). */
  orderIndex: z.int().min(0),
  summary: text,
  /** Signals in a problem statement that suggest this pattern. */
  triggers: textList,
  templateCpp: z.string().default(""),
  templatePython: z.string().default(""),
  templatePython2: z.string().default(""),
  timeComplexity: z.string().default(""),
  spaceComplexity: z.string().default(""),
  pitfallsCommon: textList,
  pitfallsCpp: textList,
  pitfallsPython: textList,
  pitfallsPython2: textList,
  notesMd: z.string().default(""),
});

export const problemContentSchema = z.strictObject({
  slug,
  title: text,
  url: z.url(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  /** e.g. ["blind75", "neetcode150"] */
  lists: z.array(slug).default([]),
  /** Short ORIGINAL paraphrase — never copy the LeetCode statement. */
  summary: z.string().trim().max(600).default(""),
  /** Pattern slugs (at least one). */
  patterns: z.array(slug).min(1),
});

export const flashcardContentSchema = z
  .strictObject({
    /** Stable identifier; the row id is derived from it. Changing it creates a NEW card. */
    key,
    deck: z.enum(["trigger", "syntax", "complexity"]),
    /** Required for syntax cards, must be omitted/null otherwise. */
    language: language.nullable().default(null),
    front: text,
    back: text,
    /** Optional pattern slug. */
    pattern: slug.nullable().default(null),
  })
  .superRefine((card, ctx) => {
    if (card.deck === "syntax" && !card.language) {
      ctx.addIssue({ code: "custom", path: ["language"], message: "syntax cards need a language" });
    }
    if (card.deck !== "syntax" && card.language) {
      ctx.addIssue({ code: "custom", path: ["language"], message: "only syntax cards may set a language" });
    }
  });

export const recognitionContentSchema = z.strictObject({
  /** Stable identifier; the row id is derived from it. */
  key,
  /** Original, disguised problem description the user must classify. */
  summary: text,
  /** Answer pattern slug. */
  pattern: slug,
  dataStructure: z.string().default(""),
  complexity: z.string().default(""),
  /** Optional problem slug this item is based on. */
  problem: slug.nullable().default(null),
});

export const contentFileSchemas = {
  patterns: z.array(patternContentSchema),
  problems: z.array(problemContentSchema),
  flashcards: z.array(flashcardContentSchema),
  recognition: z.array(recognitionContentSchema),
} as const;

export type PatternContent = z.output<typeof patternContentSchema>;
export type ProblemContent = z.output<typeof problemContentSchema>;
export type FlashcardContent = z.output<typeof flashcardContentSchema>;
export type RecognitionContent = z.output<typeof recognitionContentSchema>;

export type ContentBundle = {
  patterns: PatternContent[];
  problems: ProblemContent[];
  flashcards: FlashcardContent[];
  recognition: RecognitionContent[];
};

export type ContentFileName = keyof typeof contentFileSchemas;
export const CONTENT_FILES: readonly ContentFileName[] = ["patterns", "problems", "flashcards", "recognition"];

export class ContentValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid seed content:\n  - ${issues.join("\n  - ")}`);
    this.name = "ContentValidationError";
  }
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const v of values) (seen.has(v) ? dups : seen).add(v);
  return [...dups];
}

/**
 * Validates raw parsed JSON for all four files: shape, unique slugs/keys, and cross-references.
 * Throws ContentValidationError listing every problem (file + path) at once.
 */
export function validateContent(raw: Record<ContentFileName, unknown>): ContentBundle {
  const issues: string[] = [];
  const parsed: Partial<ContentBundle> = {};
  for (const name of CONTENT_FILES) {
    const result = contentFileSchemas[name].safeParse(raw[name]);
    if (result.success) {
      (parsed as Record<string, unknown>)[name] = result.data;
    } else {
      for (const issue of result.error.issues) {
        issues.push(`content/${name}.json ${issue.path.length ? `[${issue.path.join(".")}]` : ""}: ${issue.message}`);
      }
    }
  }
  if (issues.length) throw new ContentValidationError(issues);
  const bundle = parsed as ContentBundle;

  for (const d of duplicates(bundle.patterns.map((p) => p.slug))) issues.push(`content/patterns.json: duplicate slug "${d}"`);
  for (const d of duplicates(bundle.problems.map((p) => p.slug))) issues.push(`content/problems.json: duplicate slug "${d}"`);
  for (const d of duplicates(bundle.flashcards.map((f) => f.key))) issues.push(`content/flashcards.json: duplicate key "${d}"`);
  for (const d of duplicates(bundle.recognition.map((r) => r.key))) issues.push(`content/recognition.json: duplicate key "${d}"`);

  const patternSlugs = new Set(bundle.patterns.map((p) => p.slug));
  const problemSlugs = new Set(bundle.problems.map((p) => p.slug));
  bundle.problems.forEach((p, i) => {
    for (const s of p.patterns) {
      if (!patternSlugs.has(s)) issues.push(`content/problems.json [${i}] "${p.slug}": unknown pattern "${s}"`);
    }
  });
  bundle.flashcards.forEach((f, i) => {
    if (f.pattern && !patternSlugs.has(f.pattern)) {
      issues.push(`content/flashcards.json [${i}] "${f.key}": unknown pattern "${f.pattern}"`);
    }
  });
  bundle.recognition.forEach((r, i) => {
    if (!patternSlugs.has(r.pattern)) issues.push(`content/recognition.json [${i}] "${r.key}": unknown pattern "${r.pattern}"`);
    if (r.problem && !problemSlugs.has(r.problem)) {
      issues.push(`content/recognition.json [${i}] "${r.key}": unknown problem "${r.problem}"`);
    }
  });

  if (issues.length) throw new ContentValidationError(issues);
  return bundle;
}

// ---------------------------------------------------------------------------
// Deterministic ids
// ---------------------------------------------------------------------------

/** Fixed namespace for Mnemo content ids. Never change it (ids would change). */
export const MNEMO_UUID_NAMESPACE = "3b0f5c9e-6a7d-4c21-9e4b-8d2f1a6c7e50";

/** RFC 4122 version-5 (SHA-1, name-based) UUID. */
export function uuidV5(name: string, namespace: string = MNEMO_UUID_NAMESPACE): string {
  const ns = Buffer.from(namespace.replace(/-/g, ""), "hex");
  if (ns.length !== 16) throw new Error(`Invalid namespace uuid "${namespace}"`);
  const hash = createHash("sha1").update(ns).update(name, "utf8").digest();
  const b = Buffer.from(hash.subarray(0, 16));
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Row id for a seeded flashcard. */
export const flashcardId = (key: string) => uuidV5(`flashcard:${key}`);
/** Row id for a seeded recognition item. */
export const recognitionItemId = (key: string) => uuidV5(`recognition:${key}`);
