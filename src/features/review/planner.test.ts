import { describe, expect, it } from "vitest";
import type { Language, ReviewItemType } from "@/types";
import type {
  PlanStep,
  PlannerCandidateProblem,
  PlannerChallenge,
  PlannerDueItem,
  PlannerInput,
  PlannerPattern,
} from "./plan-types";
import {
  ESTIMATE_SECONDS,
  MAX_SPRINT_ITEMS,
  MIN_SPRINT_ITEMS,
  RECOGNITION_SPRINT_ITEM_SECONDS,
  budgetSecondsFor,
  challengeHref,
  formatEstimate,
  planSession,
  problemHref,
  templateHref,
} from "./planner";

// --- Factories ---------------------------------------------------------------

let seq = 0;
const nextId = (prefix: string) => `${prefix}${++seq}`;
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

function dueItem(itemType: ReviewItemType, overrides: Partial<PlannerDueItem> = {}): PlannerDueItem {
  const id = overrides.reviewItemId ?? nextId(`${itemType}-`);
  const inline = itemType === "flashcard" || itemType === "recognition";
  return {
    reviewItemId: id,
    itemType,
    refId: overrides.refId ?? `ref-${id}`,
    language: inline ? null : "cpp",
    title: `Title ${id}`,
    href: inline ? null : `/somewhere/${id}`,
    due: day(1),
    ...overrides,
  };
}
const flash = (o: Partial<PlannerDueItem> = {}) => dueItem("flashcard", o);
const recog = (o: Partial<PlannerDueItem> = {}) => dueItem("recognition", o);
const tmpl = (o: Partial<PlannerDueItem> = {}) => dueItem("template", o);
const redo = (o: Partial<PlannerDueItem> = {}) => dueItem("problem", o);

function challenge(overrides: Partial<PlannerChallenge> = {}): PlannerChallenge {
  const id = overrides.challengeId ?? nextId("ch-");
  return {
    challengeId: id,
    problemId: `p-${id}`,
    slug: `slug-${id}`,
    title: `Challenge ${id}`,
    language: null,
    fromDisplayName: "Ada",
    createdAt: day(1),
    ...overrides,
  };
}

function problem(overrides: Partial<PlannerCandidateProblem> = {}): PlannerCandidateProblem {
  const id = overrides.problemId ?? nextId("prob-");
  return {
    problemId: id,
    slug: `slug-${id}`,
    title: `Problem ${id}`,
    difficulty: "easy",
    attemptedLanguages: [],
    ...overrides,
  };
}

function pattern(overrides: Partial<PlannerPattern> = {}): PlannerPattern {
  const id = overrides.patternId ?? nextId("pat-");
  return {
    patternId: id,
    slug: `pattern-${id}`,
    name: `Pattern ${id}`,
    orderIndex: 0,
    mastery: { cpp: 0, python: 0, python2: 0 },
    mastered: { cpp: false, python: false, python2: false },
    problems: [problem()],
    ...overrides,
  };
}

function input(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    minutes: 30,
    language: "cpp",
    preferredLanguage: "cpp",
    due: [],
    challenges: [],
    patterns: [],
    recognitionPoolSize: 0,
    newProblemSeconds: 1500,
    ...overrides,
  };
}

const ids = (steps: PlanStep[]) => steps.map((s) => s.id);
const byKind = (steps: PlanStep[], kind: PlanStep["kind"]) => steps.filter((s) => s.kind === kind);
const sum = (steps: PlanStep[]) => steps.reduce((t, s) => t + s.estimateSeconds, 0);

// --- Helpers -----------------------------------------------------------------

describe("constants and helpers", () => {
  it("exposes the agreed estimates", () => {
    expect(ESTIMATE_SECONDS).toEqual({ flashcard: 20, recognition: 30, template: 180, problem: 900 });
    expect(RECOGNITION_SPRINT_ITEM_SECONDS).toBe(30);
    expect(MIN_SPRINT_ITEMS).toBe(4);
    expect(MAX_SPRINT_ITEMS).toBe(20);
  });

  it("builds hrefs with an encoded slug", () => {
    expect(templateHref("two-pointers", "cpp")).toBe("/drills?pattern=two-pointers&language=cpp&from=today");
    expect(problemHref("two-sum", "python")).toBe("/problems/two-sum?language=python&from=today");
    expect(problemHref("a b/c", "cpp")).toBe("/problems/a%20b%2Fc?language=cpp&from=today");
    expect(templateHref("a&b", "python")).toBe("/drills?pattern=a%26b&language=python&from=today");
    expect(challengeHref("two-sum", "cpp", "c1")).toBe(
      "/problems/two-sum?language=cpp&challenge=c1&from=today",
    );
  });

  it("formats estimates", () => {
    expect(formatEstimate(0)).toBe("0s");
    expect(formatEstimate(20)).toBe("20s");
    expect(formatEstimate(59)).toBe("59s");
    expect(formatEstimate(60)).toBe("1 min");
    expect(formatEstimate(180)).toBe("3 min");
    expect(formatEstimate(900)).toBe("15 min");
    expect(formatEstimate(3600)).toBe("1 h");
    expect(formatEstimate(3900)).toBe("1 h 5 min");
    expect(formatEstimate(7200)).toBe("2 h");
    expect(formatEstimate(-5)).toBe("0s");
    expect(formatEstimate(Number.NaN)).toBe("0s");
  });
});

// --- Budget ------------------------------------------------------------------

describe("budget", () => {
  it.each([
    [0, 60],
    [-10, 60],
    [1, 60],
    [20, 1200],
    [20.4, 1200],
    [20.5, 1260],
    [240, 14400],
    [500, 14400],
    [Number.NaN, 60],
    [Number.POSITIVE_INFINITY, 60],
  ])("minutes %s -> %s seconds", (minutes, expected) => {
    expect(budgetSecondsFor(minutes)).toBe(expected);
    expect(planSession(input({ minutes })).budgetSeconds).toBe(expected);
  });
});

// --- Empty input ---------------------------------------------------------------

describe("empty input", () => {
  it("returns an empty plan", () => {
    const plan = planSession(input());
    expect(plan).toEqual({ budgetSeconds: 1800, totalSeconds: 0, steps: [], skippedReviews: 0 });
  });

  it("returns only a sprint when only recognition items exist", () => {
    const plan = planSession(input({ minutes: 5, recognitionPoolSize: 100 }));
    expect(ids(plan.steps)).toEqual(["sprint"]);
    expect(plan.steps[0].count).toBe(10);
  });
});

// --- Due reviews ---------------------------------------------------------------

describe("due reviews", () => {
  it("keeps the given order and builds single steps for templates and problems", () => {
    const a = tmpl({ reviewItemId: "a", refId: "pat-a", title: "Two Pointers", href: "/drills?pattern=tp" });
    const b = redo({ reviewItemId: "b", refId: "prob-b", title: "Two Sum", href: "/problems/two-sum" });
    const c = tmpl({ reviewItemId: "c" });
    const plan = planSession(input({ minutes: 60, due: [a, b, c] }));
    expect(ids(plan.steps)).toEqual(["review:a", "review:b", "review:c"]);
    expect(plan.steps[0]).toEqual({
      id: "review:a",
      kind: "review",
      title: "Two Pointers",
      detail: "Template review",
      href: "/drills?pattern=tp",
      language: "cpp",
      estimateSeconds: 180,
      reviewItemId: "a",
      itemType: "template",
      refId: "pat-a",
    });
    expect(plan.steps[1].detail).toBe("Problem redo");
    expect(plan.steps[1].estimateSeconds).toBe(900);
    expect(plan.steps[1].href).toBe("/problems/two-sum");
  });

  it("greedily skips a 15-minute problem redo that doesn't fit but keeps later flashcards", () => {
    const due = [tmpl({ reviewItemId: "t1" }), redo({ reviewItemId: "p1" }), flash(), flash(), flash()];
    // 5 min = 300s: template 180 -> 120 left; redo 900 doesn't fit; 3 flashcards = 60 fit.
    const plan = planSession(input({ minutes: 5, due }));
    expect(ids(plan.steps)).toEqual(["review:t1", "review:flashcards"]);
    expect(plan.steps[1].count).toBe(3);
    expect(plan.skippedReviews).toBe(1);
    expect(plan.totalSeconds).toBe(240);
  });

  it("counts every review that doesn't fit", () => {
    const due = [redo(), redo(), tmpl(), flash(), flash(), flash(), flash()];
    // 1 min = 60s: redo, redo, template skipped; 3 flashcards fit (60s), 4th skipped.
    const plan = planSession(input({ minutes: 1, due }));
    expect(plan.skippedReviews).toBe(4);
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0].count).toBe(3);
    expect(plan.totalSeconds).toBe(60);
  });

  it("includes an item that exactly fills the budget", () => {
    const plan = planSession(input({ minutes: 15, due: [redo({ reviewItemId: "x" })] }));
    expect(ids(plan.steps)).toEqual(["review:x"]);
    expect(plan.totalSeconds).toBe(900);
    expect(plan.skippedReviews).toBe(0);
  });

  describe("language filtering", () => {
    const due = [
      tmpl({ reviewItemId: "tc", language: "cpp" }),
      tmpl({ reviewItemId: "tp", language: "python" }),
      redo({ reviewItemId: "pc", language: "cpp" }),
      redo({ reviewItemId: "pp", language: "python" }),
      flash({ reviewItemId: "f" }),
      recog({ reviewItemId: "r" }),
    ];

    it("cpp keeps cpp templates/problems plus flashcards and recognition", () => {
      const plan = planSession(input({ minutes: 120, language: "cpp", due }));
      expect(ids(plan.steps)).toEqual(["review:tc", "review:pc", "review:flashcards", "review:recognition"]);
      expect(plan.skippedReviews).toBe(0);
    });

    it("python keeps python templates/problems plus flashcards and recognition", () => {
      const plan = planSession(input({ minutes: 120, language: "python", due }));
      expect(ids(plan.steps)).toEqual(["review:tp", "review:pp", "review:flashcards", "review:recognition"]);
    });

    it("both keeps everything", () => {
      const plan = planSession(input({ minutes: 120, language: "both", due }));
      expect(ids(plan.steps)).toEqual([
        "review:tc",
        "review:tp",
        "review:pc",
        "review:pp",
        "review:flashcards",
        "review:recognition",
      ]);
    });

    it("filtered-out items are not counted as skipped", () => {
      const plan = planSession(input({ minutes: 1, language: "cpp", due: [tmpl({ language: "python" })] }));
      expect(plan.skippedReviews).toBe(0);
      expect(plan.steps).toEqual([]);
    });
  });

  describe("collapsing flashcards and recognition", () => {
    it("collapses all included flashcards into one step at the first flashcard's position", () => {
      const due = [
        tmpl({ reviewItemId: "t1" }),
        flash({ reviewItemId: "f1" }),
        tmpl({ reviewItemId: "t2" }),
        flash({ reviewItemId: "f2" }),
        recog({ reviewItemId: "r1" }),
        flash({ reviewItemId: "f3" }),
        redo({ reviewItemId: "p1" }),
        recog({ reviewItemId: "r2" }),
      ];
      const plan = planSession(input({ minutes: 60, due }));
      expect(ids(plan.steps)).toEqual([
        "review:t1",
        "review:flashcards",
        "review:t2",
        "review:recognition",
        "review:p1",
      ]);
      const f = plan.steps[1];
      expect(f).toEqual({
        id: "review:flashcards",
        kind: "review",
        title: "Review 3 flashcards",
        detail: "Flashcard",
        href: null,
        language: null,
        estimateSeconds: 60,
        itemType: "flashcard",
        count: 3,
        reviewItemIds: ["f1", "f2", "f3"],
      });
      const r = plan.steps[3];
      expect(r.title).toBe("Review 2 recognition items");
      expect(r.itemType).toBe("recognition");
      expect(r.count).toBe(2);
      expect(r.estimateSeconds).toBe(60);
      expect(r.reviewItemIds).toEqual(["r1", "r2"]);
      expect(r.href).toBeNull();
      expect(r.reviewItemId).toBeUndefined();
    });

    it("uses singular titles for a single item", () => {
      const plan = planSession(input({ due: [flash(), recog()] }));
      expect(plan.steps.map((s) => s.title)).toEqual(["Review 1 flashcard", "Review 1 recognition item"]);
    });

    it("keeps collecting flashcards around skipped items", () => {
      // 5 min = 300s.
      const due = [
        tmpl({ reviewItemId: "t1" }), // 180
        tmpl({ reviewItemId: "t2" }), // 180 -> 360 > 300, skipped
        flash({ reviewItemId: "f1" }), // 200
        redo({ reviewItemId: "p1" }), // skipped
        flash({ reviewItemId: "f2" }), // 220
      ];
      const plan = planSession(input({ minutes: 5, due }));
      expect(ids(plan.steps)).toEqual(["review:t1", "review:flashcards"]);
      expect(plan.steps[1].reviewItemIds).toEqual(["f1", "f2"]);
      expect(plan.skippedReviews).toBe(2);
    });
  });
});

// --- Challenges ----------------------------------------------------------------

describe("challenges", () => {
  it("adds the oldest accepted challenge", () => {
    const newer = challenge({ challengeId: "new", createdAt: day(5) });
    const older = challenge({
      challengeId: "old",
      createdAt: day(2),
      slug: "two-sum",
      title: "Two Sum",
      problemId: "p-two-sum",
      fromDisplayName: "Grace",
    });
    const plan = planSession(input({ minutes: 30, challenges: [newer, older], newProblemSeconds: 1500 }));
    const steps = byKind(plan.steps, "challenge");
    expect(steps).toHaveLength(1);
    expect(steps[0]).toEqual({
      id: "challenge:old",
      kind: "challenge",
      title: "Two Sum",
      detail: "Challenge from Grace",
      href: "/problems/two-sum?language=cpp&challenge=old&from=today",
      language: "cpp",
      estimateSeconds: 1500,
      problemId: "p-two-sum",
      challengeId: "old",
    });
  });

  it("adds at most one challenge", () => {
    const plan = planSession(
      input({ minutes: 240, challenges: [challenge(), challenge(), challenge()], newProblemSeconds: 600 }),
    );
    expect(byKind(plan.steps, "challenge")).toHaveLength(1);
  });

  it("skips challenges whose language conflicts with a single-language session", () => {
    const py = challenge({ challengeId: "py", language: "python", createdAt: day(1) });
    const cpp = challenge({ challengeId: "cpp", language: "cpp", createdAt: day(2) });
    const plan = planSession(input({ language: "cpp", challenges: [py, cpp] }));
    expect(byKind(plan.steps, "challenge").map((s) => s.id)).toEqual(["challenge:cpp"]);
    expect(plan.steps.find((s) => s.kind === "challenge")?.language).toBe("cpp");
  });

  it("a null-language challenge takes the session language", () => {
    const plan = planSession(input({ language: "python", preferredLanguage: "cpp", challenges: [challenge()] }));
    const c = byKind(plan.steps, "challenge")[0];
    expect(c.language).toBe("python");
    expect(c.href).toContain("language=python");
  });

  it("in both mode a null-language challenge uses the preferred language", () => {
    const plan = planSession(input({ language: "both", preferredLanguage: "python", challenges: [challenge()] }));
    expect(byKind(plan.steps, "challenge")[0].language).toBe("python");
  });

  it("in both mode a language-specific challenge keeps its language", () => {
    const plan = planSession(
      input({ language: "both", preferredLanguage: "python", challenges: [challenge({ language: "cpp" })] }),
    );
    expect(byKind(plan.steps, "challenge")[0].language).toBe("cpp");
  });

  it("skips a challenge whose problem is already a due problem review in the plan", () => {
    const dup = challenge({ challengeId: "dup", problemId: "p-x", createdAt: day(1) });
    const other = challenge({ challengeId: "other", problemId: "p-y", createdAt: day(3) });
    const plan = planSession(
      input({
        minutes: 60,
        due: [redo({ reviewItemId: "r", refId: "p-x" })],
        challenges: [dup, other],
        newProblemSeconds: 900,
      }),
    );
    expect(ids(plan.steps)).toEqual(["review:r", "challenge:other"]);
  });

  it("does not skip a challenge whose problem review was filtered out or didn't fit", () => {
    const dup = challenge({ challengeId: "dup", problemId: "p-x" });
    const plan = planSession(
      input({
        minutes: 20,
        due: [redo({ reviewItemId: "r", refId: "p-x", language: "python" })],
        challenges: [dup],
        newProblemSeconds: 900,
      }),
    );
    expect(ids(plan.steps)).toEqual(["challenge:dup"]);
  });

  it("does not add a challenge that doesn't fit the remaining budget", () => {
    const plan = planSession(
      input({ minutes: 20, due: [redo()], challenges: [challenge()], newProblemSeconds: 1500 }),
    );
    expect(byKind(plan.steps, "challenge")).toHaveLength(0);
  });

  it("orders ties on createdAt by challengeId", () => {
    const plan = planSession(
      input({ challenges: [challenge({ challengeId: "b" }), challenge({ challengeId: "a" })] }),
    );
    expect(byKind(plan.steps, "challenge")[0].id).toBe("challenge:a");
  });
});

// --- New problem ----------------------------------------------------------------

describe("new problem", () => {
  it("picks from the first unmastered pattern by orderIndex, then slug", () => {
    const later = pattern({ patternId: "later", slug: "a", orderIndex: 2 });
    const firstB = pattern({ patternId: "firstB", slug: "b", orderIndex: 1 });
    const firstA = pattern({
      patternId: "firstA",
      slug: "a",
      name: "Sliding Window",
      orderIndex: 1,
      problems: [problem({ problemId: "pa", slug: "longest-substring", title: "Longest Substring" })],
    });
    const plan = planSession(input({ patterns: [later, firstB, firstA] }));
    expect(byKind(plan.steps, "new_problem")).toEqual([
      {
        id: "new:pa:cpp",
        kind: "new_problem",
        title: "Longest Substring",
        detail: "Next pattern: Sliding Window",
        href: "/problems/longest-substring?language=cpp&from=today",
        language: "cpp",
        estimateSeconds: 1500,
        problemId: "pa",
        patternId: "firstA",
      },
    ]);
  });

  it("skips patterns mastered in the session language", () => {
    const mastered = pattern({ patternId: "m", orderIndex: 0, mastered: { cpp: true, python: false, python2: false } });
    const next = pattern({ patternId: "n", orderIndex: 1 });
    const cpp = planSession(input({ language: "cpp", patterns: [mastered, next] }));
    expect(byKind(cpp.steps, "new_problem")[0].patternId).toBe("n");
    const py = planSession(input({ language: "python", patterns: [mastered, next] }));
    expect(byKind(py.steps, "new_problem")[0].patternId).toBe("m");
  });

  it("skips patterns whose problems are all attempted in the language", () => {
    const done = pattern({
      patternId: "done",
      orderIndex: 0,
      problems: [problem({ attemptedLanguages: ["cpp"] }), problem({ attemptedLanguages: ["cpp", "python"] })],
    });
    const empty = pattern({ patternId: "empty", orderIndex: 1, problems: [] });
    const next = pattern({ patternId: "next", orderIndex: 2 });
    const plan = planSession(input({ language: "cpp", patterns: [done, empty, next] }));
    expect(byKind(plan.steps, "new_problem")[0].patternId).toBe("next");
  });

  it("orders candidates by difficulty, then title", () => {
    const p = pattern({
      problems: [
        problem({ problemId: "hard", difficulty: "hard", title: "A" }),
        problem({ problemId: "medB", difficulty: "medium", title: "B" }),
        problem({ problemId: "medA", difficulty: "medium", title: "A" }),
        problem({ problemId: "easyAttempted", difficulty: "easy", title: "A", attemptedLanguages: ["cpp"] }),
      ],
    });
    const plan = planSession(input({ patterns: [p] }));
    expect(byKind(plan.steps, "new_problem")[0].problemId).toBe("medA");
  });

  it("skips candidates already in the plan (as a review or the challenge)", () => {
    const p = pattern({
      problems: [
        problem({ problemId: "x", title: "A" }),
        problem({ problemId: "y", title: "B" }),
        problem({ problemId: "z", title: "C" }),
      ],
    });
    const plan = planSession(
      input({
        minutes: 120,
        due: [redo({ refId: "x" })],
        challenges: [challenge({ problemId: "y" })],
        patterns: [p],
        newProblemSeconds: 900,
      }),
    );
    expect(byKind(plan.steps, "new_problem")[0].problemId).toBe("z");
  });

  it("is not added when it doesn't fit", () => {
    const plan = planSession(input({ minutes: 20, patterns: [pattern()], newProblemSeconds: 1500 }));
    expect(byKind(plan.steps, "new_problem")).toHaveLength(0);
  });

  it("is not added when every pattern is mastered", () => {
    const plan = planSession(
      input({ language: "both", patterns: [pattern({ mastered: { cpp: true, python: true, python2: false } })] }),
    );
    expect(byKind(plan.steps, "new_problem")).toHaveLength(0);
  });

  describe("both languages", () => {
    it("chooses the language that is further behind", () => {
      const p = pattern({ mastery: { cpp: 30, python: 70, python2: 0 } });
      const plan = planSession(input({ language: "both", preferredLanguage: "python", patterns: [p] }));
      const step = byKind(plan.steps, "new_problem")[0];
      expect(step.language).toBe("cpp");
      expect(step.id).toMatch(/:cpp$/);
      expect(step.href).toContain("language=cpp");
    });

    it("breaks mastery ties with the preferred language", () => {
      const p = pattern({ mastery: { cpp: 40, python: 40, python2: 0 } });
      const py = planSession(input({ language: "both", preferredLanguage: "python", patterns: [p] }));
      expect(byKind(py.steps, "new_problem")[0].language).toBe("python");
      const cpp = planSession(input({ language: "both", preferredLanguage: "cpp", patterns: [p] }));
      expect(byKind(cpp.steps, "new_problem")[0].language).toBe("cpp");
    });

    it("only considers unmastered languages", () => {
      const p = pattern({ mastery: { cpp: 10, python: 90, python2: 0 }, mastered: { cpp: true, python: false, python2: false } });
      const plan = planSession(input({ language: "both", patterns: [p] }));
      expect(byKind(plan.steps, "new_problem")[0].language).toBe("python");
    });

    it("falls back to the other unmastered language when the behind one has no candidate", () => {
      const p = pattern({
        mastery: { cpp: 10, python: 50, python2: 0 },
        problems: [problem({ problemId: "only", attemptedLanguages: ["cpp"] })],
      });
      const plan = planSession(input({ language: "both", patterns: [p] }));
      expect(byKind(plan.steps, "new_problem")[0].id).toBe("new:only:python");
    });

    it("moves to the next pattern when neither language has a candidate", () => {
      const p1 = pattern({
        patternId: "p1",
        orderIndex: 0,
        problems: [problem({ attemptedLanguages: ["cpp", "python"] })],
      });
      const p2 = pattern({ patternId: "p2", orderIndex: 1 });
      const plan = planSession(input({ language: "both", patterns: [p1, p2] }));
      expect(byKind(plan.steps, "new_problem")[0].patternId).toBe("p2");
    });

    it("uses a pattern mastered in one language but not the other", () => {
      const p1 = pattern({
        patternId: "p1",
        orderIndex: 0,
        mastery: { cpp: 90, python: 20, python2: 0 },
        mastered: { cpp: true, python: false, python2: false },
      });
      const plan = planSession(input({ language: "both", preferredLanguage: "cpp", patterns: [p1] }));
      const step = byKind(plan.steps, "new_problem")[0];
      expect(step.patternId).toBe("p1");
      expect(step.language).toBe("python");
    });

    it("never picks a language the user has no progress in", () => {
      const p = pattern({ mastery: { cpp: 30, python: 60, python2: 0 } });
      const plan = planSession(input({ language: "both", preferredLanguage: "python", patterns: [p] }));
      expect(byKind(plan.steps, "new_problem")[0].language).toBe("cpp");
      const onlyPreferred = planSession(
        input({ language: "both", preferredLanguage: "cpp", patterns: [pattern({ mastered: { cpp: true, python: false, python2: false } })] }),
      );
      expect(byKind(onlyPreferred.steps, "new_problem")).toHaveLength(0);
    });

    it("includes Python 2 once the user has progress in it", () => {
      const p = pattern({ mastery: { cpp: 50, python: 0, python2: 10 } });
      const plan = planSession(input({ language: "both", preferredLanguage: "cpp", patterns: [p] }));
      expect(byKind(plan.steps, "new_problem")[0].language).toBe("python2");
    });
  });
});

// --- Recognition sprint -----------------------------------------------------------

describe("recognition sprint", () => {
  it("fills remaining time, capped at MAX_SPRINT_ITEMS", () => {
    const plan = planSession(input({ minutes: 60, recognitionPoolSize: 500 }));
    expect(plan.steps).toEqual([
      {
        id: "sprint",
        kind: "recognition_sprint",
        title: "Recognition sprint (20 items)",
        detail: expect.any(String),
        href: null,
        language: null,
        estimateSeconds: 600,
        count: 20,
      },
    ]);
  });

  it("is capped by the recognition pool size", () => {
    const plan = planSession(input({ minutes: 60, recognitionPoolSize: 7 }));
    expect(plan.steps[0].count).toBe(7);
    expect(plan.steps[0].estimateSeconds).toBe(210);
  });

  it("is sized by the remaining time", () => {
    // 3 min = 180s; template 180 leaves 0 -> no sprint. 4 min: 60s left -> 2 items -> no sprint.
    expect(byKind(planSession(input({ minutes: 4, due: [tmpl()], recognitionPoolSize: 99 })).steps, "recognition_sprint")).toHaveLength(0);
    // 6 min = 360s; template 180 leaves 180 -> 6 items.
    const plan = planSession(input({ minutes: 6, due: [tmpl()], recognitionPoolSize: 99 }));
    expect(byKind(plan.steps, "recognition_sprint")[0].count).toBe(6);
  });

  it("is added at exactly MIN_SPRINT_ITEMS", () => {
    // 2 min = 120s -> 4 items.
    const plan = planSession(input({ minutes: 2, recognitionPoolSize: 50 }));
    expect(plan.steps[0].count).toBe(4);
    expect(plan.steps[0].title).toBe("Recognition sprint (4 items)");
  });

  it("is not added when fewer than MIN_SPRINT_ITEMS fit", () => {
    expect(planSession(input({ minutes: 1, recognitionPoolSize: 50 })).steps).toEqual([]);
  });

  it("is not added when the pool is smaller than MIN_SPRINT_ITEMS", () => {
    expect(planSession(input({ minutes: 60, recognitionPoolSize: 3 })).steps).toEqual([]);
  });

  it("comes last", () => {
    const plan = planSession(
      input({
        minutes: 90,
        due: [flash(), tmpl()],
        challenges: [challenge()],
        patterns: [pattern()],
        recognitionPoolSize: 100,
      }),
    );
    expect(plan.steps.map((s) => s.kind)).toEqual([
      "review",
      "review",
      "challenge",
      "new_problem",
      "recognition_sprint",
    ]);
  });
});

// --- Totals and presets ---------------------------------------------------------------

function richInput(minutes: number, language: PlannerInput["language"] = "cpp"): PlannerInput {
  seq = 0;
  const due: PlannerDueItem[] = [];
  for (let i = 0; i < 6; i++) due.push(flash({ due: day(i + 1) }));
  due.splice(2, 0, tmpl({ reviewItemId: "t1", language: "cpp" }));
  due.splice(4, 0, redo({ reviewItemId: "p1", language: "cpp" }));
  due.push(recog(), recog());
  due.push(tmpl({ reviewItemId: "t2", language: "python" }));
  return input({
    minutes,
    language,
    due,
    challenges: [challenge({ challengeId: "c1", createdAt: day(3) })],
    patterns: [
      pattern({ patternId: "pat1", orderIndex: 0, mastered: { cpp: true, python: true, python2: false } }),
      pattern({ patternId: "pat2", orderIndex: 1, mastery: { cpp: 20, python: 10, python2: 0 } }),
    ],
    recognitionPoolSize: 40,
    newProblemSeconds: 1500,
  });
}

describe("totals", () => {
  it.each([1, 2, 5, 10, 15, 20, 25, 30, 45, 60, 90, 120, 240])(
    "never exceeds the budget (%s min) and equals the sum of estimates",
    (minutes) => {
      for (const lang of ["cpp", "python", "both"] as const) {
        const plan = planSession(richInput(minutes, lang));
        expect(plan.totalSeconds).toBe(sum(plan.steps));
        expect(plan.totalSeconds).toBeLessThanOrEqual(plan.budgetSeconds);
        expect(new Set(ids(plan.steps)).size).toBe(plan.steps.length);
      }
    },
  );

  it("is deterministic", () => {
    expect(planSession(richInput(45, "both"))).toEqual(planSession(richInput(45, "both")));
  });
});

describe("presets", () => {
  it("20 min: reviews only, skipping what doesn't fit, then a sprint", () => {
    // Reviews: 6 flashcards 120 + t1 180 + p1 900 + 2 recognition 60 = 1260 > 1200.
    // Order: f f t1 f p1 f f f r r.  f,f(40) t1(220) f(240) p1(1140) f f f(1200) r r skipped.
    const plan = planSession(richInput(20));
    expect(plan.budgetSeconds).toBe(1200);
    expect(ids(plan.steps)).toEqual(["review:flashcards", "review:t1", "review:p1"]);
    expect(plan.steps[0].count).toBe(6);
    expect(plan.skippedReviews).toBe(2);
    expect(plan.totalSeconds).toBe(1200);
  });

  it("45 min: reviews + challenge, then a sprint", () => {
    // Reviews 1260; challenge 1500 -> 2760; 2700 budget -> challenge doesn't fit!
    // So: reviews 1260, no challenge (1500 > 1440), no new problem, sprint min(48,20,40)=20 -> 600.
    const plan = planSession(richInput(45));
    expect(plan.budgetSeconds).toBe(2700);
    expect(ids(plan.steps)).toEqual(["review:flashcards", "review:t1", "review:p1", "review:recognition", "sprint"]);
    expect(plan.skippedReviews).toBe(0);
    expect(plan.totalSeconds).toBe(1860);
  });

  it("45 min with a 20-minute problem timer fits the challenge", () => {
    const plan = planSession({ ...richInput(45), newProblemSeconds: 1200 });
    expect(plan.steps.map((s) => s.kind)).toEqual(["review", "review", "review", "review", "challenge", "recognition_sprint"]);
    // 2700 - 1260 - 1200 = 240 -> 8 items.
    expect(byKind(plan.steps, "recognition_sprint")[0].count).toBe(8);
    expect(plan.totalSeconds).toBe(2700);
  });

  it("90 min: reviews + challenge + new problem + sprint", () => {
    // 5400: reviews 1260, challenge 1500 -> 2760, new 1500 -> 4260, 1140 left -> 38 -> 20 items 600.
    const plan = planSession(richInput(90));
    expect(ids(plan.steps)).toEqual([
      "review:flashcards",
      "review:t1",
      "review:p1",
      "review:recognition",
      "challenge:c1",
      `new:${byKind(plan.steps, "new_problem")[0].problemId}:cpp`,
      "sprint",
    ]);
    expect(byKind(plan.steps, "new_problem")[0].patternId).toBe("pat2");
    expect(plan.totalSeconds).toBe(4860);
  });

  it("90 min both: includes the python template and picks the further-behind language", () => {
    const plan = planSession(richInput(90, "both"));
    expect(ids(plan.steps)).toContain("review:t2");
    const fresh = byKind(plan.steps, "new_problem")[0];
    expect(fresh.language).toBe("python" satisfies Language);
    expect(byKind(plan.steps, "challenge")[0].language).toBe("cpp");
  });
});
