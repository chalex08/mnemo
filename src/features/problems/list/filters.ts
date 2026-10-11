/**
 * Pure filter / sort / URL helpers for the /problems list. Client- and server-safe.
 *
 * URL params: q, list, pattern, difficulty, status, lang, sort, dir
 *   e.g. /problems?pattern=two-pointers&status=due&lang=python
 */
import { isLanguage, type Language } from "@/lib/language";
import type { Difficulty } from "@/types";
import type { ProblemListRow } from "../list-queries";
import { isProblemStatus, matchesStatus, type ProblemStatus } from "../status";

export const SORT_KEYS = ["title", "difficulty", "lastAttempted", "status"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";

export const SORT_LABELS: Record<SortKey, string> = {
  title: "Title",
  difficulty: "Difficulty",
  lastAttempted: "Last attempted",
  status: "Status",
};

export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];

export const LIST_LABELS: Record<string, string> = {
  blind75: "Blind 75",
  neetcode150: "NeetCode 150",
};
export const listLabel = (list: string) => LIST_LABELS[list] ?? list;

export type ProblemFilters = {
  q: string;
  list: string | null;
  pattern: string | null;
  difficulty: Difficulty | null;
  status: ProblemStatus | null;
  /** null = follow the global language. */
  lang: Language | null;
  sort: SortKey;
  dir: SortDir;
};

export const DEFAULT_FILTERS: ProblemFilters = {
  q: "",
  list: null,
  pattern: null,
  difficulty: null,
  status: null,
  lang: null,
  sort: "title",
  dir: "asc",
};

type RawParams = Record<string, string | string[] | undefined> | URLSearchParams;

function get(params: RawParams, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const v = params[name];
  return Array.isArray(v) ? v[0] : v;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Parses (and sanitises) filters from page searchParams or URLSearchParams. Unknown values are dropped. */
export function parseProblemFilters(params: RawParams): ProblemFilters {
  const slugOrNull = (v: string | undefined) => (v && SLUG_RE.test(v) ? v : null);
  const difficulty = get(params, "difficulty");
  const status = get(params, "status");
  const lang = get(params, "lang");
  const sort = get(params, "sort");
  const dir = get(params, "dir");
  return {
    q: (get(params, "q") ?? "").slice(0, 100),
    list: slugOrNull(get(params, "list")),
    pattern: slugOrNull(get(params, "pattern")),
    difficulty: DIFFICULTIES.includes(difficulty as Difficulty) ? (difficulty as Difficulty) : null,
    status: isProblemStatus(status) ? status : null,
    lang: isLanguage(lang) ? lang : null,
    sort: (SORT_KEYS as readonly string[]).includes(sort ?? "") ? (sort as SortKey) : DEFAULT_FILTERS.sort,
    dir: dir === "desc" ? "desc" : "asc",
  };
}

/** Serialises filters to a query string (without "?"), omitting defaults. */
export function filtersToQuery(f: ProblemFilters): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.list) p.set("list", f.list);
  if (f.pattern) p.set("pattern", f.pattern);
  if (f.difficulty) p.set("difficulty", f.difficulty);
  if (f.status) p.set("status", f.status);
  if (f.lang) p.set("lang", f.lang);
  if (f.sort !== DEFAULT_FILTERS.sort) p.set("sort", f.sort);
  if (f.dir !== DEFAULT_FILTERS.dir) p.set("dir", f.dir);
  return p.toString();
}

/** Number of narrowing filters set (search excluded), for the mobile "Filters (n)" button. */
export function activeFilterCount(f: ProblemFilters): number {
  return [f.list, f.pattern, f.difficulty, f.status].filter(Boolean).length;
}

const DIFFICULTY_RANK: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };
/** Sort order for "status": most urgent first. */
const STATUS_RANK: Record<ProblemStatus, number> = {
  due: 0,
  struggling: 1,
  learning: 2,
  mastered: 3,
  unattempted: 4,
};

const byTitle = (a: ProblemListRow, b: ProblemListRow) =>
  a.title.localeCompare(b.title, undefined, { sensitivity: "base" });

/** Filters, searches and sorts rows using the status of `language`. Returns a new array. */
export function applyProblemFilters(
  rows: readonly ProblemListRow[],
  f: ProblemFilters,
  language: Language,
): ProblemListRow[] {
  const q = f.q.trim().toLowerCase();
  const out = rows.filter(
    (r) =>
      (!q || r.title.toLowerCase().includes(q)) &&
      (!f.list || r.lists.includes(f.list)) &&
      (!f.pattern || r.patterns.some((p) => p.slug === f.pattern)) &&
      (!f.difficulty || r.difficulty === f.difficulty) &&
      (!f.status || matchesStatus(r.status[language], f.status)),
  );

  const sign = f.dir === "desc" ? -1 : 1;
  const compare = (a: ProblemListRow, b: ProblemListRow): number => {
    switch (f.sort) {
      case "title":
        return sign * byTitle(a, b);
      case "difficulty":
        return sign * (DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty]) || byTitle(a, b);
      case "status":
        return sign * (STATUS_RANK[a.status[language].status] - STATUS_RANK[b.status[language].status]) || byTitle(a, b);
      case "lastAttempted": {
        const ta = a.status[language].lastAttemptAt;
        const tb = b.status[language].lastAttemptAt;
        // Never-attempted rows always go last.
        if (!ta && !tb) return byTitle(a, b);
        if (!ta) return 1;
        if (!tb) return -1;
        // asc = most recent first (the natural reading of "last attempted").
        return sign * (new Date(tb).getTime() - new Date(ta).getTime()) || byTitle(a, b);
      }
    }
  };
  return out.sort(compare);
}

/** Count of rows due in `language`. */
export function countDue(rows: readonly ProblemListRow[], language: Language): number {
  return rows.reduce((n, r) => n + (r.status[language].due ? 1 : 0), 0);
}
