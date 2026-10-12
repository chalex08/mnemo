import { describe, expect, it } from "vitest";
import { leaderboardHref, parseLeaderboardParams, plural, rankRows } from "./core";

describe("rankRows", () => {
  const row = (userId: string, value: number, displayName = userId, tiebreak?: number | null) => ({
    userId,
    displayName,
    value,
    tiebreak,
  });

  it("sorts by value desc and shares ranks on ties (1, 1, 3)", () => {
    const ranked = rankRows([row("c", 5), row("a", 10), row("b", 10), row("d", 0)]);
    expect(ranked.map((r) => [r.userId, r.rank])).toEqual([
      ["a", 1],
      ["b", 1],
      ["c", 3],
      ["d", 4],
    ]);
  });

  it("orders ties by display name (case-insensitive), keeping zero rows at the bottom", () => {
    const ranked = rankRows([row("1", 0, "zed"), row("2", 3, "bob"), row("3", 3, "Alice"), row("4", 0, "amy")]);
    expect(ranked.map((r) => r.displayName)).toEqual(["Alice", "bob", "amy", "zed"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 1, 3, 3]);
  });

  it("uses the tiebreak (lower is better, missing last) before sharing a rank", () => {
    const ranked = rankRows([row("a", 5, "a", 40), row("b", 5, "b", 30), row("c", 5, "c", 30), row("d", 5, "d", null)]);
    expect(ranked.map((r) => [r.userId, r.rank])).toEqual([
      ["b", 1],
      ["c", 1],
      ["a", 3],
      ["d", 4],
    ]);
  });

  it("handles empty input and does not mutate", () => {
    expect(rankRows([])).toEqual([]);
    const input = [row("a", 1), row("b", 2)];
    rankRows(input);
    expect(input.map((r) => r.userId)).toEqual(["a", "b"]);
  });
});

describe("parseLeaderboardParams", () => {
  it("defaults to hours this week", () => {
    expect(parseLeaderboardParams({})).toEqual({ metric: "hours", period: "week", language: null });
  });

  it("applies per-metric defaults", () => {
    expect(parseLeaderboardParams({ metric: "solved" })).toEqual({ metric: "solved", period: "week", language: "all" });
    expect(parseLeaderboardParams({ metric: "streak" })).toEqual({ metric: "streak", period: "current", language: null });
    expect(parseLeaderboardParams({ metric: "patterns" })).toEqual({ metric: "patterns", period: null, language: "combined" });
    expect(parseLeaderboardParams({ metric: "sprint" })).toEqual({ metric: "sprint", period: "all", language: null });
  });

  it("keeps valid options", () => {
    expect(parseLeaderboardParams({ metric: "solved", period: "all", lang: "python" })).toEqual({
      metric: "solved",
      period: "all",
      language: "python",
    });
    expect(parseLeaderboardParams({ metric: "streak", period: "longest" }).period).toBe("longest");
    expect(parseLeaderboardParams({ metric: "patterns", lang: "cpp" }).language).toBe("cpp");
  });

  it("drops unsupported or invalid options", () => {
    expect(parseLeaderboardParams({ metric: "bogus", period: "all", lang: "cpp" })).toEqual({
      metric: "hours",
      period: "all",
      language: null,
    });
    expect(parseLeaderboardParams({ metric: "streak", period: "week" }).period).toBe("current");
    expect(parseLeaderboardParams({ metric: "patterns", period: "week", lang: "all" })).toEqual({
      metric: "patterns",
      period: null,
      language: "combined",
    });
    expect(parseLeaderboardParams({ metric: "solved", lang: "combined" }).language).toBe("all");
  });

  it("uses the first value of repeated params", () => {
    expect(parseLeaderboardParams({ metric: ["sprint", "hours"], period: ["week"] })).toMatchObject({
      metric: "sprint",
      period: "week",
    });
  });
});

describe("leaderboardHref", () => {
  it("includes only the options a metric supports", () => {
    expect(leaderboardHref({ metric: "hours" })).toBe("/leaderboard?metric=hours&period=week");
    expect(leaderboardHref({ metric: "patterns", period: "week", language: "python" })).toBe(
      "/leaderboard?metric=patterns&lang=python",
    );
    expect(leaderboardHref({ metric: "solved", period: "all", language: "cpp" })).toBe(
      "/leaderboard?metric=solved&period=all&lang=cpp",
    );
  });

  it("carries over options that stay valid when switching metric", () => {
    // Sprints are language-neutral, so the language filter is dropped.
    expect(leaderboardHref({ metric: "sprint", period: "week", language: "cpp" })).toBe(
      "/leaderboard?metric=sprint&period=week",
    );
    expect(leaderboardHref({ metric: "streak", period: "week", language: "cpp" })).toBe(
      "/leaderboard?metric=streak&period=current",
    );
  });
});

describe("plural", () => {
  it("pluralises", () => {
    expect(plural(1, "day")).toBe("1 day");
    expect(plural(0, "day")).toBe("0 days");
    expect(plural(2, "problem")).toBe("2 problems");
  });
});
