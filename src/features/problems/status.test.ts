import { describe, expect, it } from "vitest";
import { computeProblemStatus, matchesStatus, STATUS_LABELS, type StatusAttempt } from "./status";

const at = (outcome: StatusAttempt["outcome"], day: number): StatusAttempt => ({
  outcome,
  startedAt: new Date(Date.UTC(2026, 0, day)),
});

describe("computeProblemStatus", () => {
  it("is unattempted with no attempts", () => {
    const s = computeProblemStatus([], false);
    expect(s).toEqual({
      status: "unattempted",
      due: false,
      struggling: false,
      mastered: false,
      attemptCount: 0,
      lastAttemptAt: null,
      lastOutcome: null,
    });
  });

  it("unattempted beats due", () => {
    const s = computeProblemStatus([], true);
    expect(s.status).toBe("unattempted");
    expect(s.due).toBe(true);
  });

  it("is learning after a single clean solve", () => {
    const s = computeProblemStatus([at("solved_clean", 1)], false);
    expect(s.status).toBe("learning");
    expect(s.mastered).toBe(false);
    expect(s.attemptCount).toBe(1);
    expect(s.lastOutcome).toBe("solved_clean");
  });

  it("is learning after solved_hints", () => {
    expect(computeProblemStatus([at("solved_hints", 1)], false).status).toBe("learning");
  });

  it.each(["read_solution", "failed"] as const)("is struggling when the latest attempt is %s", (outcome) => {
    const s = computeProblemStatus([at("solved_clean", 1), at(outcome, 2)], false);
    expect(s.status).toBe("struggling");
    expect(s.struggling).toBe(true);
  });

  it("only the latest attempt decides struggling", () => {
    const s = computeProblemStatus([at("failed", 1), at("solved_hints", 2)], false);
    expect(s.struggling).toBe(false);
    expect(s.status).toBe("learning");
  });

  it("is mastered after two consecutive clean solves when not due", () => {
    const s = computeProblemStatus([at("failed", 1), at("solved_clean", 2), at("solved_clean", 3)], false);
    expect(s.status).toBe("mastered");
    expect(s.mastered).toBe(true);
  });

  it("is not mastered when the two latest are not both clean", () => {
    expect(computeProblemStatus([at("solved_clean", 1), at("solved_hints", 2)], false).mastered).toBe(false);
    expect(computeProblemStatus([at("solved_hints", 1), at("solved_clean", 2)], false).mastered).toBe(false);
  });

  it("is not mastered when due, and due wins", () => {
    const s = computeProblemStatus([at("solved_clean", 1), at("solved_clean", 2)], true);
    expect(s.mastered).toBe(false);
    expect(s.status).toBe("due");
  });

  it("due beats struggling but keeps the struggling flag", () => {
    const s = computeProblemStatus([at("read_solution", 1)], true);
    expect(s.status).toBe("due");
    expect(s.struggling).toBe(true);
    expect(s.due).toBe(true);
  });

  it("sorts attempts by startedAt regardless of input order and accepts ISO strings", () => {
    const s = computeProblemStatus(
      [
        { outcome: "solved_clean", startedAt: "2026-01-03T00:00:00.000Z" },
        { outcome: "failed", startedAt: "2026-01-01T00:00:00.000Z" },
        { outcome: "solved_clean", startedAt: "2026-01-02T00:00:00.000Z" },
      ],
      false,
    );
    expect(s.status).toBe("mastered");
    expect(s.attemptCount).toBe(3);
    expect(s.lastAttemptAt?.toISOString()).toBe("2026-01-03T00:00:00.000Z");
    expect(s.lastOutcome).toBe("solved_clean");
  });
});

describe("matchesStatus", () => {
  it("matches on flags, not just the primary status", () => {
    const s = computeProblemStatus([at("failed", 1)], true);
    expect(matchesStatus(s, "due")).toBe(true);
    expect(matchesStatus(s, "struggling")).toBe(true);
    expect(matchesStatus(s, "mastered")).toBe(false);
    expect(matchesStatus(s, "unattempted")).toBe(false);
    expect(matchesStatus(s, "learning")).toBe(false);
  });

  it("matches unattempted and learning", () => {
    expect(matchesStatus(computeProblemStatus([], false), "unattempted")).toBe(true);
    expect(matchesStatus(computeProblemStatus([at("solved_hints", 1)], false), "learning")).toBe(true);
  });

  it("has a label for every status", () => {
    expect(Object.keys(STATUS_LABELS).sort()).toEqual(["due", "learning", "mastered", "struggling", "unattempted"]);
  });
});
