/**
 * Pure pairing of C++/Python syntax cards by their content key. The content's convention (the
 * source of truth, checked by content/validate.ts and documented in CONTRACTS §14) is
 * `syntax.<pair>.<cpp|python>`: `syntax.heap-min.cpp` pairs with `syntax.heap-min.python`.
 * The older `syntax-<cpp|python>-<concept>` form is still understood.
 */
import type { Language } from "@/types";

const PAIR_KEY = /^syntax\.(.+)\.(cpp|python)$/;
const LEGACY_KEY = /^syntax-(cpp|python)-(.+)$/;

/** Parses a syntax-card key into language + concept, or null if it doesn't follow a convention. */
export function parseSyntaxKey(key: string): { language: Language; concept: string } | null {
  const pair = PAIR_KEY.exec(key);
  if (pair) return { language: pair[2] as Language, concept: pair[1] };
  const legacy = LEGACY_KEY.exec(key);
  if (legacy) return { language: legacy[1] as Language, concept: legacy[2] };
  return null;
}

export type SyntaxPair<T> = { concept: string; cpp: T; python: T };
export type UnpairedCard<T> = { concept: string; card: T };

export type PairingResult<T> = {
  pairs: SyntaxPair<T>[];
  onlyCpp: UnpairedCard<T>[];
  onlyPython: UnpairedCard<T>[];
};

/**
 * Groups keyed items into C++/Python pairs. Items whose key doesn't follow the convention are
 * ignored. Output is sorted by concept for stable rendering. If a key appears twice, the first wins.
 */
export function pairSyntaxCards<T>(items: readonly { key: string; card: T }[]): PairingResult<T> {
  const byConcept = new Map<string, { cpp?: T; python?: T }>();
  for (const { key, card } of items) {
    const parsed = parseSyntaxKey(key);
    if (!parsed) continue;
    const entry = byConcept.get(parsed.concept) ?? {};
    if (entry[parsed.language] === undefined) entry[parsed.language] = card;
    byConcept.set(parsed.concept, entry);
  }
  const result: PairingResult<T> = { pairs: [], onlyCpp: [], onlyPython: [] };
  const concepts = [...byConcept.keys()].sort((a, b) => a.localeCompare(b));
  for (const concept of concepts) {
    const { cpp, python } = byConcept.get(concept)!;
    if (cpp !== undefined && python !== undefined) result.pairs.push({ concept, cpp, python });
    else if (cpp !== undefined) result.onlyCpp.push({ concept, card: cpp });
    else if (python !== undefined) result.onlyPython.push({ concept, card: python });
  }
  return result;
}

/** "sort-descending" -> "Sort descending". */
export function conceptLabel(concept: string): string {
  const s = concept.replace(/[-_.]+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : concept;
}
