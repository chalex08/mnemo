import { describe, expect, it } from "vitest";

import { describeEvent, formatFeedDuration, formatRelativeTime, type DescribableEvent } from "./copy";

const author = { username: "sam", displayName: "Sam" };
const ev = (type: string, payload: unknown, refs?: DescribableEvent["refs"]): DescribableEvent => ({
  type,
  payload,
  author,
  refs,
});
const ada = { userId: "11111111-1111-4111-8111-111111111111", username: "ada", displayName: "Ada" };

describe("formatFeedDuration", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatFeedDuration(45)).toBe("45 s");
    expect(formatFeedDuration(0)).toBe("0 s");
    expect(formatFeedDuration(720)).toBe("12 min");
    expect(formatFeedDuration(3900)).toBe("1 h 5 min");
    expect(formatFeedDuration(7200)).toBe("2 h");
    expect(formatFeedDuration(3599)).toBe("1 h");
  });
  it("returns null for junk", () => {
    expect(formatFeedDuration(undefined)).toBeNull();
    expect(formatFeedDuration("12")).toBeNull();
    expect(formatFeedDuration(-5)).toBeNull();
    expect(formatFeedDuration(Number.NaN)).toBeNull();
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-10-12T12:00:00Z");
  it("formats recent times", () => {
    expect(formatRelativeTime("2026-10-12T11:59:30Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-10-12T11:15:00Z", now)).toBe("45m ago");
    expect(formatRelativeTime("2026-10-12T09:00:00Z", now)).toBe("3h ago");
    expect(formatRelativeTime("2026-10-10T12:00:00Z", now)).toBe("2d ago");
    expect(formatRelativeTime("2026-09-01T12:00:00Z", now)).toMatch(/Sep/);
    expect(formatRelativeTime("not a date", now)).toBe("");
  });
});

describe("describeEvent", () => {
  it("problem_solved", () => {
    const d = describeEvent(
      ev("problem_solved", {
        slug: "two-sum-ii",
        title: "Two Sum II",
        language: "python",
        outcome: "solved_clean",
        durationSeconds: 720,
      }),
    );
    expect(d.text).toBe("Sam solved Two Sum II in Python 3 in 12 min");
    expect(d.href).toBe("/problems/two-sum-ii?language=python");
    expect(d.language).toBe("python");
    expect(d.duration).toBe("12 min");
    expect(d.parts).toContainEqual({ kind: "link", text: "Two Sum II", href: "/problems/two-sum-ii?language=python" });
    expect(d.parts).toContainEqual({ kind: "language", language: "python" });
  });

  it("problem_solved with hints / read solution, and problem_redo", () => {
    const base = { slug: "x", title: "X", language: "cpp", durationSeconds: 45 };
    expect(describeEvent(ev("problem_solved", { ...base, outcome: "solved_hints" })).text).toBe(
      "Sam solved X with hints in C++ in 45 s",
    );
    expect(describeEvent(ev("problem_solved", { ...base, outcome: "read_solution" })).text).toBe(
      "Sam studied the solution to X in C++ in 45 s",
    );
    expect(describeEvent(ev("problem_redo", { ...base, outcome: "solved_clean" })).text).toBe(
      "Sam re-solved X in C++ in 45 s",
    );
  });

  it("template_mastered", () => {
    const d = describeEvent(ev("template_mastered", { slug: "sliding-window", name: "Sliding Window", language: "cpp" }));
    expect(d.text).toBe("Sam mastered the Sliding Window template in C++");
    expect(d.href).toBe("/patterns/sliding-window");
  });

  it("drill_completed", () => {
    const d = describeEvent(
      ev("drill_completed", {
        slug: "sliding-window",
        name: "Sliding Window",
        language: "cpp",
        rating: "perfect",
        durationSeconds: 90,
      }),
    );
    expect(d.text).toBe("Sam completed a C++ drill of Sliding Window — perfect");
    expect(d.href).toBe("/patterns/sliding-window");
    expect(d.duration).toBe("2 min");
    expect(describeEvent(ev("drill_completed", {})).href).toBe("/drills");
  });

  it("mock_completed", () => {
    const d = describeEvent(
      ev("mock_completed", { language: "python", problemCount: 3, solvedCount: 2, durationMinutes: 45 }),
    );
    expect(d.text).toBe("Sam finished a mock interview in Python 3: 2/3 solved in 45 min");
    expect(d.href).toBe("/mock");
  });

  it("sprint_completed", () => {
    const d = describeEvent(
      ev("sprint_completed", { name: "Recognition sprint · 17/20", problemsSolved: 17, total: 20, minutes: 6, language: null }),
    );
    expect(d.text).toBe("Sam finished a recognition sprint: 17/20 correct in 6 min");
    // Older events that carried a language still render without one.
    const legacy = describeEvent(ev("sprint_completed", { name: "x", problemsSolved: 5, minutes: 30, language: "cpp" }));
    expect(legacy.text).toBe("Sam finished a recognition sprint: 5 correct in 30 min");
    expect(d.href).toBe("/sprints");
  });

  it("streak_milestone", () => {
    const d = describeEvent(ev("streak_milestone", { days: 30 }));
    expect(d.text).toBe("Sam hit a 30-day streak 🔥");
    expect(d.href).toBe("/u/sam");
  });

  it("pattern_mastered", () => {
    const d = describeEvent(ev("pattern_mastered", { slug: "two-pointers", name: "Two Pointers" }));
    expect(d.text).toBe("Sam mastered the Two Pointers pattern");
    expect(d.href).toBe("/patterns/two-pointers");
    expect(d.language).toBeNull();
  });

  it("challenge_sent resolves the recipient", () => {
    const payload = { toUserId: ada.userId, slug: "two-sum", title: "Two Sum", language: "cpp" };
    const d = describeEvent(ev("challenge_sent", payload, { [ada.userId]: ada }));
    expect(d.text).toBe("Sam challenged Ada to Two Sum in C++");
    expect(d.parts).toContainEqual({ kind: "user", username: "ada", displayName: "Ada" });
    expect(d.href).toBe("/challenges");
    expect(describeEvent(ev("challenge_sent", { ...payload, language: null })).text).toBe(
      "Sam challenged a friend to Two Sum",
    );
  });

  it("challenge_completed resolves the sender", () => {
    const payload = { fromUserId: ada.userId, slug: "two-sum", title: "Two Sum", language: "python", outcome: "solved_clean" };
    expect(describeEvent(ev("challenge_completed", payload, { [ada.userId]: ada })).text).toBe(
      "Sam completed Ada’s challenge: Two Sum in Python 3",
    );
    expect(describeEvent(ev("challenge_completed", payload)).text).toBe("Sam completed a challenge: Two Sum in Python 3");
  });

  it("joined, with and without inviter", () => {
    expect(describeEvent(ev("joined", { invitedBy: null })).text).toBe("Sam joined Mnemo");
    expect(describeEvent(ev("joined", { invitedBy: ada.userId }, { [ada.userId]: ada })).text).toBe(
      "Sam joined Mnemo, invited by Ada",
    );
    expect(describeEvent(ev("joined", { invitedBy: "unknown" }, {})).text).toBe("Sam joined Mnemo");
  });

  it("never crashes on malformed payloads", () => {
    const types = [
      "problem_solved",
      "problem_redo",
      "template_mastered",
      "drill_completed",
      "mock_completed",
      "sprint_completed",
      "streak_milestone",
      "pattern_mastered",
      "challenge_sent",
      "challenge_completed",
      "joined",
      "something_new",
    ];
    const junk: unknown[] = [null, undefined, 42, "str", [], {}, { slug: 5, title: {}, language: "rust", days: "x" }];
    for (const type of types) {
      for (const payload of junk) {
        const d = describeEvent(ev(type, payload));
        expect(d.text.startsWith("Sam ")).toBe(true);
        expect(d.text).not.toMatch(/undefined|null|NaN|\[object/);
        expect(d.language).toBeNull();
      }
    }
    expect(describeEvent(ev("problem_solved", {})).text).toBe("Sam solved a problem");
    expect(describeEvent(ev("streak_milestone", {})).text).toBe("Sam kept their streak going 🔥");
    expect(describeEvent(ev("pattern_mastered", {})).text).toBe("Sam mastered a new pattern");
    expect(describeEvent(ev("sprint_completed", {})).text).toBe("Sam finished a recognition sprint");
    expect(describeEvent(ev("mock_completed", {})).text).toBe("Sam finished a mock interview");
    expect(describeEvent(ev("something_new", {})).text).toBe("Sam was active");
    expect(describeEvent({ type: "joined", payload: {}, author: { username: "", displayName: "" } }).text).toBe(
      "Someone joined Mnemo",
    );
  });
});
