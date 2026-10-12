/**
 * Validates /content/*.json: `npx tsx content/validate.ts`
 *
 * 1. Shape + cross-references, using the exact zod schemas the seeder uses (src/db/seed/content-schema.ts):
 *    strict keys, kebab-case slugs, duplicate slugs/keys, unknown pattern/problem slugs, syntax-language rule.
 * 2. Content rules on top of the seed format:
 *    - patterns: unique orderIndex, 4-8 triggers, 3-6 common pitfalls, language pitfalls, all three templates,
 *      complexities and notes present.
 *    - problems: url matches slug, lists are known, Blind 75 subset of NeetCode 150, list sizes, every pattern used.
 *    - flashcards: key prefix matches deck/language; paired syntax cards (`syntax.<pair-key>.<cpp|python|python2>`,
 *      the pair key lives in the card key because the schema has no pair column) exist in every language.
 *    - recognition: near-miss pairs (`recog-nm-<name>-a|b`) complete with different answers; every pattern covered;
 *      a linked problem lists the item's answer pattern.
 * Template compilation and smoke tests live in content/check-templates.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { CONTENT_FILES, ContentValidationError, validateContent, type ContentBundle, type ContentFileName } from "../src/db/seed/content-schema";

const DIR = import.meta.dirname;
const LISTS = new Set(["blind75", "neetcode150"]);
const EXPECTED_LIST_SIZES: Record<string, number> = { blind75: 75, neetcode150: 150 };
const MIN_RECOGNITION_PER_PATTERN = 5;
const LANGUAGES = ["cpp", "python", "python2"] as const;
const PAIRED_KEY = /^syntax\.([a-z0-9]+(?:-[a-z0-9]+)*)\.(cpp|python2|python)$/;
const NEAR_MISS_KEY = /^recog-nm-(.+)-(a|b)$/;

function checkContentRules(c: ContentBundle): { errors: string[]; stats: string[] } {
  const errors: string[] = [];
  const stats: string[] = [];
  const err = (file: ContentFileName, id: string, msg: string) => errors.push(`content/${file}.json "${id}": ${msg}`);
  const countBy = <T>(items: T[], key: (t: T) => string) => {
    const m = new Map<string, number>();
    for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
    return m;
  };
  const between = (n: number, lo: number, hi: number) => n >= lo && n <= hi;

  // Patterns
  const orderDups = [...countBy(c.patterns, (p) => String(p.orderIndex))].filter(([, n]) => n > 1);
  for (const [o] of orderDups) errors.push(`content/patterns.json: duplicate orderIndex ${o}`);
  for (const p of c.patterns) {
    if (!between(p.triggers.length, 4, 8)) err("patterns", p.slug, `needs 4-8 triggers (has ${p.triggers.length})`);
    if (!between(p.pitfallsCommon.length, 3, 6)) err("patterns", p.slug, `needs 3-6 common pitfalls (has ${p.pitfallsCommon.length})`);
    if (!p.pitfallsCpp.length) err("patterns", p.slug, "needs C++ pitfalls");
    if (!p.pitfallsPython.length) err("patterns", p.slug, "needs Python 3 pitfalls");
    if (!p.pitfallsPython2.length) err("patterns", p.slug, "needs Python 2 pitfalls");
    if (!p.templateCpp.trim()) err("patterns", p.slug, "missing templateCpp");
    if (!p.templatePython.trim()) err("patterns", p.slug, "missing templatePython");
    if (!p.templatePython2.trim()) err("patterns", p.slug, "missing templatePython2");
    if (/#include|using namespace/.test(p.templateCpp)) err("patterns", p.slug, "templateCpp must not contain #include / using namespace (LeetCode style)");
    if (!p.timeComplexity.trim() || !p.spaceComplexity.trim()) err("patterns", p.slug, "missing time/space complexity");
    if (!p.notesMd.trim()) err("patterns", p.slug, "missing notesMd");
  }

  // Problems
  const usedPatterns = new Set(c.problems.flatMap((p) => p.patterns));
  for (const p of c.problems) {
    if (p.url !== `https://leetcode.com/problems/${p.slug}/`) err("problems", p.slug, `url should be https://leetcode.com/problems/${p.slug}/`);
    for (const l of p.lists) if (!LISTS.has(l)) err("problems", p.slug, `unknown list "${l}"`);
    if (p.lists.includes("blind75") && !p.lists.includes("neetcode150")) err("problems", p.slug, "Blind 75 problems are part of NeetCode 150");
    if (!p.summary) err("problems", p.slug, "missing summary");
    if (new Set(p.patterns).size !== p.patterns.length) err("problems", p.slug, "duplicate pattern slug");
  }
  for (const [list, size] of Object.entries(EXPECTED_LIST_SIZES)) {
    const n = c.problems.filter((p) => p.lists.includes(list)).length;
    if (n !== size) errors.push(`content/problems.json: list "${list}" has ${n} problems, expected ${size}`);
  }
  for (const p of c.patterns) if (!usedPatterns.has(p.slug)) err("patterns", p.slug, "no problem uses this pattern");
  const byDifficulty = countBy(c.problems, (p) => p.difficulty);
  stats.push(`problems: ${c.problems.length} (${[...byDifficulty].map(([d, n]) => `${d} ${n}`).join(", ")})`);

  // Flashcards
  const pairs = new Map<string, Set<string>>();
  for (const f of c.flashcards) {
    const paired = PAIRED_KEY.exec(f.key);
    if (paired) {
      const [, pairKey, lang] = paired;
      if (f.deck !== "syntax") err("flashcards", f.key, "paired cards must be in the syntax deck");
      if (f.language !== lang) err("flashcards", f.key, `language should be "${lang}" to match the key`);
      if (!pairs.has(pairKey)) pairs.set(pairKey, new Set());
      pairs.get(pairKey)!.add(lang);
      continue;
    }
    const expectedPrefix = f.deck === "syntax" ? `syntax-${f.language}-` : `${f.deck}-`;
    if (!f.key.startsWith(expectedPrefix)) err("flashcards", f.key, `key should start with "${expectedPrefix}" (or be syntax.<pair>.<lang>)`);
  }
  for (const [pairKey, langs] of pairs) {
    const missing = LANGUAGES.filter((l) => !langs.has(l));
    if (missing.length) errors.push(`content/flashcards.json: pair "${pairKey}" is missing ${missing.join(", ")}`);
  }
  const decks = countBy(c.flashcards, (f) => (f.deck === "syntax" ? `syntax/${f.language}` : f.deck));
  stats.push(`flashcards: ${c.flashcards.length} (${[...decks].map(([d, n]) => `${d} ${n}`).join(", ")}; ${pairs.size} cross-language pairs)`);

  // Recognition
  const nearMiss = new Map<string, Map<string, string>>();
  for (const r of c.recognition) {
    const m = NEAR_MISS_KEY.exec(r.key);
    if (!m) continue;
    if (!nearMiss.has(m[1])) nearMiss.set(m[1], new Map());
    nearMiss.get(m[1])!.set(m[2], r.pattern);
  }
  for (const [name, sides] of nearMiss) {
    if (sides.size !== 2) errors.push(`content/recognition.json: near-miss pair "${name}" needs both -a and -b`);
    else if (sides.get("a") === sides.get("b")) errors.push(`content/recognition.json: near-miss pair "${name}" has the same pattern on both sides`);
  }
  const problemPatterns = new Map(c.problems.map((p) => [p.slug, p.patterns]));
  for (const r of c.recognition) {
    const linked = r.problem ? problemPatterns.get(r.problem) : undefined;
    if (linked && !linked.includes(r.pattern)) err("recognition", r.key, `answer "${r.pattern}" is not one of ${r.problem}'s patterns (${linked.join(", ")})`);
  }
  const perPattern = countBy(c.recognition, (r) => r.pattern);
  for (const p of c.patterns) {
    const n = perPattern.get(p.slug) ?? 0;
    if (n < MIN_RECOGNITION_PER_PATTERN) err("recognition", p.slug, `only ${n} recognition items (want >= ${MIN_RECOGNITION_PER_PATTERN})`);
  }
  stats.push(`recognition: ${c.recognition.length} (${nearMiss.size} near-miss pairs, ${c.recognition.filter((r) => r.problem).length} linked to problems)`);
  stats.unshift(`patterns: ${c.patterns.length}`);
  return { errors, stats };
}

function main() {
  const raw = {} as Record<ContentFileName, unknown>;
  for (const name of CONTENT_FILES) raw[name] = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  let bundle: ContentBundle;
  try {
    bundle = validateContent(raw);
  } catch (e) {
    if (!(e instanceof ContentValidationError)) throw e;
    console.error(e.message);
    process.exit(1);
  }
  const { errors, stats } = checkContentRules(bundle);
  for (const s of stats) console.log(s);
  if (errors.length) {
    console.error(`\n${errors.length} content rule violation(s):\n  - ${errors.join("\n  - ")}`);
    process.exit(1);
  }
  console.log("Content OK.");
}

main();
