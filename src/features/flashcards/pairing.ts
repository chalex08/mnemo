/**
 * Pure grouping of syntax cards across languages by their content key. The content's convention (the
 * source of truth, checked by content/validate.ts and documented in CONTRACTS §14) is
 * `syntax.<pair>.<language>`: `syntax.heap-min.cpp`, `syntax.heap-min.python` (Python 3) and
 * `syntax.heap-min.python2` are the same concept. The older `syntax-<language>-<concept>` form is
 * still understood.
 */
import { LANGUAGE_IDS, isLanguage } from "@/lib/language";
import type { Language } from "@/types";

// Longest alternative first so "python2" is never read as "python" followed by "2".
const LANG = [...LANGUAGE_IDS].sort((a, b) => b.length - a.length).join("|");
const PAIR_KEY = new RegExp(String.raw`^syntax\.(.+)\.(${LANG})$`);
const LEGACY_KEY = new RegExp(String.raw`^syntax-(${LANG})-(.+)$`);

/** Parses a syntax-card key into language + concept, or null if it doesn't follow a convention. */
export function parseSyntaxKey(key: string): { language: Language; concept: string } | null {
  const pair = PAIR_KEY.exec(key);
  if (pair && isLanguage(pair[2])) return { language: pair[2], concept: pair[1] };
  const legacy = LEGACY_KEY.exec(key);
  if (legacy && isLanguage(legacy[1])) return { language: legacy[1], concept: legacy[2] };
  return null;
}

/** One concept with its card in each language that has one (at least two). */
export type SyntaxPair<T> = { concept: string; cards: Partial<Record<Language, T>> };
export type UnpairedCard<T> = { concept: string; card: T };

export type PairingResult<T> = {
  pairs: SyntaxPair<T>[];
  /** Concepts that exist in a single language, by that language. */
  unpaired: Record<Language, UnpairedCard<T>[]>;
};

/** The languages a pair has a card for, in LANGUAGE_IDS order. */
export function pairLanguages<T>(pair: SyntaxPair<T>): Language[] {
  return LANGUAGE_IDS.filter((l) => pair.cards[l] !== undefined);
}

/**
 * Groups keyed items by concept across languages. Items whose key doesn't follow the convention are
 * ignored. Output is sorted by concept for stable rendering. If a key appears twice, the first wins.
 */
export function pairSyntaxCards<T>(items: readonly { key: string; card: T }[]): PairingResult<T> {
  const byConcept = new Map<string, Partial<Record<Language, T>>>();
  for (const { key, card } of items) {
    const parsed = parseSyntaxKey(key);
    if (!parsed) continue;
    const entry = byConcept.get(parsed.concept) ?? {};
    if (entry[parsed.language] === undefined) entry[parsed.language] = card;
    byConcept.set(parsed.concept, entry);
  }
  const result: PairingResult<T> = {
    pairs: [],
    unpaired: Object.fromEntries(LANGUAGE_IDS.map((l) => [l, []])) as unknown as Record<Language, UnpairedCard<T>[]>,
  };
  const concepts = [...byConcept.keys()].sort((a, b) => a.localeCompare(b));
  for (const concept of concepts) {
    const cards = byConcept.get(concept)!;
    const langs = LANGUAGE_IDS.filter((l) => cards[l] !== undefined);
    if (langs.length >= 2) result.pairs.push({ concept, cards });
    else if (langs.length === 1) result.unpaired[langs[0]].push({ concept, card: cards[langs[0]]! });
  }
  return result;
}

/** "sort-descending" -> "Sort descending". */
export function conceptLabel(concept: string): string {
  const s = concept.replace(/[-_.]+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : concept;
}
