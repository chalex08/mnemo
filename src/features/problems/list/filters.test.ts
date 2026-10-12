import { describe, expect, it } from "vitest";
import type { ProblemListRow } from "../list-queries";
import { computeProblemStatus, type StatusAttempt } from "../status";
import {
  applyProblemFilters,
  countDue,
  DEFAULT_FILTERS,
  filtersToQuery,
  parseProblemFilters,
  type ProblemFilters,
} from "./filters";

const at = (outcome: StatusAttempt["outcome"], day: number): StatusAttempt => ({
  outcome,
  startedAt: new Date(Date.UTC(2026, 0, day)),
});

function row(
  slug: string,
  difficulty: ProblemListRow["difficulty"],
  opts: { lists?: string[]; patterns?: string[]; python?: StatusAttempt[]; pythonDue?: boolean; cpp?: StatusAttempt[] } = {},
): ProblemListRow {
  return {
    id: slug,
    slug,
    title: slug.replace(/-/g, " "),
    difficulty,
    lists: opts.lists ?? [],
    patterns: (opts.patterns ?? []).map((s) => ({ slug: s, name: s })),
    status: {
      python: computeProblemStatus(opts.python ?? [], opts.pythonDue ?? false),
      cpp: computeProblemStatus(opts.cpp ?? [], false),
      python2: computeProblemStatus([], false),
    },
  };
}

const rows = [
  row("alpha", "hard", { lists: ["blind75"], patterns: ["two-pointers"], python: [at("failed", 3)], pythonDue: true }),
  row("bravo", "easy", { lists: ["neetcode150"], patterns: ["sliding-window"], python: [at("solved_clean", 1), at("solved_clean", 2)] }),
  row("charlie", "medium", { lists: ["blind75", "neetcode150"], patterns: ["two-pointers"], cpp: [at("solved_hints", 4)] }),
];

const f = (patch: Partial<ProblemFilters>): ProblemFilters => ({ ...DEFAULT_FILTERS, ...patch });
const slugs = (r: ProblemListRow[]) => r.map((x) => x.slug);

describe("parseProblemFilters / filtersToQuery", () => {
  it("parses valid params and drops invalid ones", () => {
    expect(
      parseProblemFilters({
        pattern: "two-pointers",
        status: "due",
        lang: "python",
        difficulty: "nope",
        list: "Bad Slug!",
        sort: "difficulty",
        dir: "desc",
        q: ["two", "ignored"],
      }),
    ).toEqual(f({ pattern: "two-pointers", status: "due", lang: "python", sort: "difficulty", dir: "desc", q: "two" }));
    expect(parseProblemFilters({})).toEqual(DEFAULT_FILTERS);
  });

  it("round-trips through the query string and omits defaults", () => {
    const filters = f({ q: "sum", list: "blind75", difficulty: "medium", status: "struggling", lang: "cpp", sort: "status" });
    const qs = filtersToQuery(filters);
    expect(parseProblemFilters(new URLSearchParams(qs))).toEqual(filters);
    expect(filtersToQuery(DEFAULT_FILTERS)).toBe("");
  });
});

describe("applyProblemFilters", () => {
  it("searches titles case-insensitively", () => {
    expect(slugs(applyProblemFilters(rows, f({ q: "BRA" }), "python"))).toEqual(["bravo"]);
  });

  it("filters by list, pattern and difficulty", () => {
    expect(slugs(applyProblemFilters(rows, f({ list: "blind75" }), "python"))).toEqual(["alpha", "charlie"]);
    expect(slugs(applyProblemFilters(rows, f({ pattern: "sliding-window" }), "python"))).toEqual(["bravo"]);
    expect(slugs(applyProblemFilters(rows, f({ difficulty: "medium" }), "python"))).toEqual(["charlie"]);
  });

  it("filters status by flags in the selected language", () => {
    expect(slugs(applyProblemFilters(rows, f({ status: "struggling" }), "python"))).toEqual(["alpha"]);
    expect(slugs(applyProblemFilters(rows, f({ status: "due" }), "python"))).toEqual(["alpha"]);
    expect(slugs(applyProblemFilters(rows, f({ status: "mastered" }), "python"))).toEqual(["bravo"]);
    expect(slugs(applyProblemFilters(rows, f({ status: "unattempted" }), "python"))).toEqual(["charlie"]);
    expect(slugs(applyProblemFilters(rows, f({ status: "unattempted" }), "cpp"))).toEqual(["alpha", "bravo"]);
    expect(slugs(applyProblemFilters(rows, f({ status: "learning" }), "cpp"))).toEqual(["charlie"]);
  });

  it("sorts by title, difficulty, status and last attempted", () => {
    expect(slugs(applyProblemFilters(rows, f({ sort: "title", dir: "desc" }), "python"))).toEqual(["charlie", "bravo", "alpha"]);
    expect(slugs(applyProblemFilters(rows, f({ sort: "difficulty" }), "python"))).toEqual(["bravo", "charlie", "alpha"]);
    expect(slugs(applyProblemFilters(rows, f({ sort: "status" }), "python"))).toEqual(["alpha", "bravo", "charlie"]);
    expect(slugs(applyProblemFilters(rows, f({ sort: "lastAttempted" }), "python"))).toEqual(["alpha", "bravo", "charlie"]);
    expect(slugs(applyProblemFilters(rows, f({ sort: "lastAttempted", dir: "desc" }), "python"))).toEqual(["bravo", "alpha", "charlie"]);
  });

  it("does not mutate the input", () => {
    const copy = [...rows];
    applyProblemFilters(rows, f({ sort: "difficulty" }), "python");
    expect(rows).toEqual(copy);
  });

  it("counts due rows per language", () => {
    expect(countDue(rows, "python")).toBe(1);
    expect(countDue(rows, "cpp")).toBe(0);
  });
});
