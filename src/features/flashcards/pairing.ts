/**
 * Pure pairing of C++/Python syntax cards by their content key:
 * `syntax-cpp-<concept>` pairs with `syntax-python-<concept>`.
 */
import type { Language } from "@/types";

const SYNTAX_KEY = /^syntax-(cpp|python)-(.+)$/;

/** Parses a syntax-card key into language + concept, or null if it doesn't follow the convention. */
export function parseSyntaxKey(key: string): { language: Language; concept: string } | null {
  const m = SYNTAX_KEY.exec(key);
  if (!m) return null;
  return { language: m[1] as Language, concept: m[2] };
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
