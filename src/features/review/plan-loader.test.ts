import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, challenges, flashcards, problemPatterns, recognitionAttempts, recognitionItems } from "@/db/schema";
import { ensureReviewItem, recordReview } from "@/lib/srs";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";

import { getCompletedStepIds, loadPlannerInput } from "./plan-loader";
import { planSession } from "./planner";

type Profile = Awaited<ReturnType<typeof createTestUser>>;

const OPTS = {
  minutes: 90,
  language: "both" as const,
  preferredLanguage: "cpp" as const,
  newFlashcardsPerDay: 20,
  problemTimerMinutes: 15,
  timeZone: "UTC",
};

let user: Profile;
let friend: Profile;

beforeEach(async () => {
  await resetDb(db);
  user = await createTestUser(db);
  friend = await createTestUser(db, { displayName: "Ada" });
});

describe("loadPlannerInput", () => {
  it("hydrates due items, accepted challenges, patterns and the recognition pool", async () => {
    const pattern = await createTestPattern(db, "two-pointers");
    const problem = await createTestProblem(db, "pair-sum");
    const other = await createTestProblem(db, "triplets");
    await db.insert(problemPatterns).values([
      { problemId: problem.id, patternId: pattern.id },
      { problemId: other.id, patternId: pattern.id },
    ]);
    await ensureReviewItem(user.userId, "template", pattern.id, "python");
    await ensureReviewItem(user.userId, "problem", problem.id, "cpp");
    await db.insert(attempts).values({ userId: user.userId, problemId: problem.id, language: "cpp", outcome: "failed" });
    await db.insert(challenges).values([
      { fromUserId: friend.userId, toUserId: user.userId, problemId: other.id, status: "accepted" },
      { fromUserId: friend.userId, toUserId: user.userId, problemId: problem.id, status: "pending" },
    ]);
    await db.insert(recognitionItems).values({ summary: "s", answerPatternId: pattern.id });

    const input = await loadPlannerInput(user.userId, OPTS);

    expect(input.due.map((d) => [d.itemType, d.language, d.href])).toEqual(
      expect.arrayContaining([
        ["template", "python", "/drills?pattern=two-pointers&language=python&from=today"],
        ["problem", "cpp", "/problems/pair-sum?language=cpp&from=today"],
      ]),
    );
    expect(input.due.find((d) => d.itemType === "problem")?.title).toBe("pair-sum");
    expect(input.challenges).toEqual([
      expect.objectContaining({ problemId: other.id, slug: "triplets", fromDisplayName: "Ada", language: null }),
    ]);
    expect(input.patterns).toHaveLength(1);
    expect(input.patterns[0].problems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ problemId: problem.id, attemptedLanguages: ["cpp"] }),
        expect.objectContaining({ problemId: other.id, attemptedLanguages: [] }),
      ]),
    );
    expect(input.recognitionPoolSize).toBe(1);
    expect(input.newProblemSeconds).toBe(900);
  });

  it("filters by language and ignores other users' data", async () => {
    const pattern = await createTestPattern(db);
    await ensureReviewItem(user.userId, "template", pattern.id, "python");
    await ensureReviewItem(user.userId, "template", pattern.id, "cpp");
    await ensureReviewItem(friend.userId, "template", pattern.id, "cpp");
    await db.insert(challenges).values({
      fromUserId: user.userId,
      toUserId: friend.userId,
      problemId: (await createTestProblem(db)).id,
      status: "accepted",
    });

    const input = await loadPlannerInput(user.userId, { ...OPTS, language: "cpp" });
    expect(input.due.map((d) => d.language)).toEqual(["cpp"]);
    expect(input.challenges).toEqual([]);
  });

  it("caps new flashcards at newFlashcardsPerDay", async () => {
    const cards = await db
      .insert(flashcards)
      .values([1, 2, 3].map((n) => ({ deck: "trigger" as const, front: `f${n}`, back: "b" })))
      .returning();
    for (const c of cards) await ensureReviewItem(user.userId, "flashcard", c.id);

    const input = await loadPlannerInput(user.userId, { ...OPTS, newFlashcardsPerDay: 2 });
    expect(input.due.filter((d) => d.itemType === "flashcard")).toHaveLength(2);
  });
});

describe("getCompletedStepIds", () => {
  it("detects reviews, new problems, challenges and sprints done since the plan was built", async () => {
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    const challenged = await createTestProblem(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });
    const [card] = await db.insert(flashcards).values({ deck: "trigger", front: "f", back: "b" }).returning();
    await ensureReviewItem(user.userId, "flashcard", card.id);
    await ensureReviewItem(user.userId, "template", pattern.id, "cpp");
    const [challenge] = await db
      .insert(challenges)
      .values({ fromUserId: friend.userId, toUserId: user.userId, problemId: challenged.id, status: "accepted" })
      .returning();
    const [item] = await db.insert(recognitionItems).values({ summary: "s", answerPatternId: pattern.id }).returning();

    const since = new Date(Date.now() - 1000);
    const input = await loadPlannerInput(user.userId, { ...OPTS, minutes: 60, language: "cpp" });
    const plan = planSession({ ...input, recognitionPoolSize: 10 });
    const ids = plan.steps.map((s) => s.id);
    expect(ids).toEqual(
      expect.arrayContaining(["review:flashcards", `challenge:${challenge.id}`, `new:${problem.id}:cpp`, "sprint"]),
    );
    expect(await getCompletedStepIds(user.userId, plan.steps, since)).toEqual([]);

    await recordReview(user.userId, "flashcard", card.id, "good", 1000);
    await db.insert(attempts).values([
      { userId: user.userId, problemId: problem.id, language: "python", outcome: "solved_clean" },
      { userId: user.userId, problemId: challenged.id, language: "cpp", outcome: "solved_clean" },
    ]);
    let done = await getCompletedStepIds(user.userId, plan.steps, since);
    // The new problem was planned in C++, so a Python attempt doesn't count.
    expect(done).toEqual(expect.arrayContaining(["review:flashcards", `challenge:${challenge.id}`]));
    expect(done).not.toContain(`new:${problem.id}:cpp`);

    await db.insert(attempts).values({ userId: user.userId, problemId: problem.id, language: "cpp", outcome: "failed" });
    const sprint = plan.steps.find((s) => s.id === "sprint")!;
    await db
      .insert(recognitionAttempts)
      .values(Array.from({ length: sprint.count! }, () => ({ userId: user.userId, itemId: item.id, correct: true })));
    done = await getCompletedStepIds(user.userId, plan.steps, since);
    expect(done).toEqual(expect.arrayContaining([`new:${problem.id}:cpp`, "sprint"]));
  });

  it("ignores activity from before the plan and from other users", async () => {
    const [card] = await db.insert(flashcards).values({ deck: "trigger", front: "f", back: "b" }).returning();
    await recordReview(user.userId, "flashcard", card.id, "again", 1000, undefined, new Date(Date.now() - 60_000));
    await recordReview(friend.userId, "flashcard", card.id, "good", 1000);
    const item = await ensureReviewItem(user.userId, "flashcard", card.id);
    const steps = [
      {
        id: "review:flashcards",
        kind: "review" as const,
        title: "Review 1 flashcard",
        detail: "Flashcard",
        href: null,
        language: null,
        estimateSeconds: 20,
        reviewItemIds: [item.id],
      },
    ];
    expect(await getCompletedStepIds(user.userId, steps, new Date(Date.now() - 1000))).toEqual([]);
  });
});
