/**
 * URL filters for /mistakes (client- and server-safe).
 *
 *   /mistakes?category=edge_case&pattern=sliding-window&language=python&page=2
 *
 * `language=none` selects mistakes without a language. Invalid values are ignored.
 */
import { isLanguage, type Language } from "@/lib/language";
import type { MistakeCategory } from "@/types";
import { MISTAKE_CATEGORIES } from "./categories";

export const MISTAKES_PAGE_SIZE = 25;

export type LanguageFilter = Language | "none";

export type MistakeFilters = {
  category: MistakeCategory | null;
  /** Pattern slug. */
  pattern: string | null;
  language: LanguageFilter | null;
  /** 1-based. */
  page: number;
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const MAX_PAGE = 10_000;

export function parseMistakeFilters(params: RawSearchParams): MistakeFilters {
  const category = first(params.category);
  const pattern = first(params.pattern);
  const language = first(params.language);
  const page = Number.parseInt(first(params.page) ?? "", 10);
  return {
    category: (MISTAKE_CATEGORIES as readonly string[]).includes(category ?? "")
      ? (category as MistakeCategory)
      : null,
    pattern: pattern && SLUG_RE.test(pattern) ? pattern : null,
    language: language === "none" || (language && isLanguage(language)) ? (language as LanguageFilter) : null,
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
  };
}

/** Builds a /mistakes href from filters (omitting defaults), e.g. for pagination links. */
export function mistakesHref(filters: Partial<MistakeFilters>): string {
  const sp = new URLSearchParams();
  if (filters.category) sp.set("category", filters.category);
  if (filters.pattern) sp.set("pattern", filters.pattern);
  if (filters.language) sp.set("language", filters.language);
  if (filters.page && filters.page > 1) sp.set("page", String(filters.page));
  const qs = sp.toString();
  return qs ? `/mistakes?${qs}` : "/mistakes";
}

export function hasActiveFilters(filters: MistakeFilters): boolean {
  return Boolean(filters.category || filters.pattern || filters.language);
}
