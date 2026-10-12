import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { flashcards, recognitionItems, reviewLogs } from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { eq } from "drizzle-orm";
import {
  ensureReviewItem,
  getDueItems,
  getReviewItem,
  getReviewStats,
  recordReview,
} from "./index";
import {
  applyRating,
  cardToRow,
  drillRatingToFsrs,
  endOfDay,
  isTemplateMature,
  newCardFields,
  normalizeItemLanguage,
  outcomeToFsrs,
  rowToCard,
  startOfDay,
  stateName,
} from "./core";

const NOW = new Date("2026-03-10T12:00:00.000Z"); // fixed reference for pure tests
const DAY = 86_400_000;

describe("srs core (pure)", () => {
  it("isTemplateMature: Review state with an interval of at least 21 days", () => {
    expect(isTemplateMature({ state: 2, scheduledDays: 21 })).toBe(true);
    expect(isTemplateMature({ state: 2, scheduledDays: 20 })).toBe(false);
    expect(isTemplateMature({ state: 1, scheduledDays: 30 })).toBe(false); // learning
    expect(isTemplateMature({ state: 3, scheduledDays: 30 })).toBe(false); // relearning
    expect(isTemplateMature({ state: 0, scheduledDays: 0 })).toBe(false);
  });

  it("maps drill ratings and outcomes", () => {
    expect(drillRatingToFsrs("perfect")).toBe("good");
    expect(drillRatingToFsrs("minor_slip")).toBe("hard");
    expect(drillRatingToFsrs("forgot")).toBe("again");
    expect(outcomeToFsrs("solved_clean")).toBe("good");
    expect(outcomeToFsrs("solved_hints")).toBe("hard");
    expect(outcomeToFsrs("read_solution")).toBe("again");
    expect(outcomeToFsrs("failed")).toBe("again");
  });

  it("enforces language rules", () => {
    expect(normalizeItemLanguage("template", "cpp")).toBe("cpp");
    expect(normalizeItemLanguage("template", "python2")).toBe("python2");
    expect(normalizeItemLanguage("problem", "python2")).toBe("python2");
    expect(normalizeItemLanguage("flashcard", undefined)).toBeNull();
    expect(() => normalizeItemLanguage("problem", undefined)).toThrow(/require a language/);
    expect(() => normalizeItemLanguage("recognition", "python")).toThrow(/language-neutral/);
    // @ts-expect-error invalid language
    expect(() => normalizeItemLanguage("template", "java")).toThrow(/require a language/);
  });

  it("round-trips card <-> row", () => {
    const fields = newCardFields(NOW);
    expect(fields.state).toBe(0);
    expect(fields.due.getTime()).toBe(NOW.getTime());
    expect(cardToRow(rowToCard(fields))).toEqual(fields);
  });

  it("transitions new -> learning -> review and lapses to relearning", () => {
    let f = newCardFields(NOW);
    f = applyRating(f, "good", NOW);
    expect(stateName(f.state)).toBe("learning");
    f = applyRating(f, "easy", f.due);
    expect(stateName(f.state)).toBe("review");
    expect(f.due.getTime()).toBeGreaterThan(NOW.getTime() + DAY);
    f = applyRating(f, "again", f.due);
    expect(stateName(f.state)).toBe("relearning");
    expect(f.lapses).toBe(1);
  });

  it("computes day boundaries in a time zone", () => {
    expect(startOfDay(NOW).toISOString()).toBe("2026-03-10T00:00:00.000Z");
    expect(endOfDay(NOW).toISOString()).toBe("2026-03-11T00:00:00.000Z");
    // Sydney is UTC+11 in March (DST): local date is 2026-03-10 23:00.
    expect(startOfDay(NOW, "Australia/Sydney").toISOString()).toBe("2026-03-09T13:00:00.000Z");
    expect(endOfDay(NOW, "Australia/Sydney").toISOString()).toBe("2026-03-10T13:00:00.000Z");
  });
});

describe("srs db functions", () => {
  beforeEach(async () => {
    await resetDb(db);
  });

  async function setup() {
    const user = await createTestUser(db);
    const other = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    const [cppCard, pyCard, neutralCard, privateMine, privateOther] = await db
      .insert(flashcards)
      .values([
        { deck: "syntax", language: "cpp", front: "sort desc?", back: "sort(v.rbegin(), v.rend())" },
        { deck: "syntax", language: "python", front: "sort desc?", back: "a.sort(reverse=True)" },
        { deck: "trigger", front: "sorted + pair sum", back: "two pointers" },
        { deck: "trigger", front: "mine", back: "mine", createdBy: user.userId },
        { deck: "trigger", front: "theirs", back: "theirs", createdBy: other.userId },
      ])
      .returning();
    const [recog] = await db
      .insert(recognitionItems)
      .values({ summary: "find pair", answerPatternId: pattern.id })
      .returning();
    return { user, other, pattern, problem, cppCard, pyCard, neutralCard, privateMine, privateOther, recog };
  }

  it("ensureReviewItem is idempotent and validates language", async () => {
    const { user, pattern, neutralCard } = await setup();
    const a = await ensureReviewItem(user.userId, "template", pattern.id, "cpp");
    const b = await ensureReviewItem(user.userId, "template", pattern.id, "cpp");
    expect(b.id).toBe(a.id);
    expect(a.state).toBe(0);
    const c = await ensureReviewItem(user.userId, "flashcard", neutralCard.id);
    const d = await ensureReviewItem(user.userId, "flashcard", neutralCard.id);
    expect(c.id).toBe(d.id);
    expect(c.language).toBeNull();

    // @ts-expect-error language required for template
    await expect(ensureReviewItem(user.userId, "template", pattern.id)).rejects.toThrow(/require a language/);
    // @ts-expect-error language forbidden for flashcard
    await expect(ensureReviewItem(user.userId, "flashcard", neutralCard.id, "cpp")).rejects.toThrow(/language-neutral/);
  });

  it("rejects missing refs and other users' private flashcards", async () => {
    const { user, privateMine, privateOther } = await setup();
    await expect(ensureReviewItem(user.userId, "problem", crypto.randomUUID(), "cpp")).rejects.toThrow(/not found/);
    await expect(ensureReviewItem(user.userId, "flashcard", privateOther.id)).rejects.toThrow(/not found/);
    await expect(ensureReviewItem(user.userId, "flashcard", privateMine.id)).resolves.toMatchObject({
      refId: privateMine.id,
    });
  });

  it("recordReview creates, schedules and logs in one go", async () => {
    const { user, problem } = await setup();
    expect(await getReviewItem(user.userId, "problem", problem.id, "python")).toBeNull();
    const { item, log } = await recordReview(user.userId, "problem", problem.id, "good", 1234.6, "python", NOW);
    expect(item.reps).toBe(1);
    expect(item.state).toBe(1);
    expect(item.lastReview?.getTime()).toBe(NOW.getTime());
    expect(item.due.getTime()).toBeGreaterThan(NOW.getTime());
    expect(log).toMatchObject({ reviewItemId: item.id, rating: "good", durationMs: 1235, userId: user.userId });

    const second = await recordReview(user.userId, "problem", problem.id, "easy", 0, "python", item.due);
    expect(second.item.id).toBe(item.id);
    expect(second.item.reps).toBe(2);
    expect(second.item.state).toBe(2);
    const logs = await db.select().from(reviewLogs).where(eq(reviewLogs.reviewItemId, item.id));
    expect(logs).toHaveLength(2);
  });

  it("rejects invalid ratings", async () => {
    const { user, problem } = await setup();
    // @ts-expect-error bad rating
    await expect(recordReview(user.userId, "problem", problem.id, "perfect", 0, "cpp")).rejects.toThrow(/Invalid review rating/);
  });

  it("schedules cpp and python independently", async () => {
    const { user, pattern } = await setup();
    const cpp = await recordReview(user.userId, "template", pattern.id, "again", 0, "cpp", NOW);
    const py = await ensureReviewItem(user.userId, "template", pattern.id, "python");
    expect(py.id).not.toBe(cpp.item.id);
    expect(py.reps).toBe(0);
    expect(cpp.item.reps).toBe(1);
    await recordReview(user.userId, "template", pattern.id, "easy", 0, "python", NOW);
    const cppAfter = await getReviewItem(user.userId, "template", pattern.id, "cpp");
    expect(cppAfter?.reps).toBe(1);
    expect(cppAfter?.due.getTime()).toBe(cpp.item.due.getTime());
  });

  it("getDueItems filters by language, privacy, type and due date", async () => {
    const s = await setup();
    const u = s.user.userId;
    const tCpp = await ensureReviewItem(u, "template", s.pattern.id, "cpp");
    const tPy = await ensureReviewItem(u, "template", s.pattern.id, "python");
    const pCpp = await ensureReviewItem(u, "problem", s.problem.id, "cpp");
    const fCpp = await ensureReviewItem(u, "flashcard", s.cppCard.id);
    const fPy = await ensureReviewItem(u, "flashcard", s.pyCard.id);
    const fNeutral = await ensureReviewItem(u, "flashcard", s.neutralCard.id);
    const fMine = await ensureReviewItem(u, "flashcard", s.privateMine.id);
    const rec = await ensureReviewItem(u, "recognition", s.recog.id);
    // Other user's items never leak.
    await ensureReviewItem(s.other.userId, "template", s.pattern.id, "cpp");

    const at = new Date(Date.now() + DAY);
    const ids = (items: { id: string }[]) => items.map((i) => i.id).sort();

    expect(ids(await getDueItems(u, { now: at }))).toEqual(
      ids([tCpp, tPy, pCpp, fCpp, fPy, fNeutral, fMine, rec]),
    );
    expect(ids(await getDueItems(u, { now: at, language: "cpp" }))).toEqual(
      ids([tCpp, pCpp, fCpp, fNeutral, fMine, rec]),
    );
    expect(ids(await getDueItems(u, { now: at, language: "python" }))).toEqual(
      ids([tPy, fPy, fNeutral, fMine, rec]),
    );
    expect(ids(await getDueItems(u, { now: at, language: "cpp", types: ["flashcard"] }))).toEqual(
      ids([fCpp, fNeutral, fMine]),
    );
    expect(await getDueItems(u, { now: at, types: [] })).toEqual([]);
    expect(await getDueItems(u, { now: at, limit: 3 })).toHaveLength(3);

    // Reviewing pushes an item into the future, so it is no longer due "now".
    await recordReview(u, "recognition", s.recog.id, "easy", 0, undefined, at);
    const dueAfter = await getDueItems(u, { now: at });
    expect(dueAfter.map((i) => i.id)).not.toContain(rec.id);

    // Ordered by due ascending.
    const dues = dueAfter.map((i) => i.due.getTime());
    expect([...dues].sort((a, b) => a - b)).toEqual(dues);
  });

  it("hides flashcards that were deleted", async () => {
    const s = await setup();
    const item = await ensureReviewItem(s.user.userId, "flashcard", s.neutralCard.id);
    await db.delete(flashcards).where(eq(flashcards.id, s.neutralCard.id));
    const due = await getDueItems(s.user.userId, { now: new Date(Date.now() + DAY) });
    expect(due.map((i) => i.id)).not.toContain(item.id);
  });

  it("getReviewStats counts due, totals, states and today's reviews", async () => {
    const s = await setup();
    const u = s.user.userId;
    await ensureReviewItem(u, "template", s.pattern.id, "cpp");
    await ensureReviewItem(u, "template", s.pattern.id, "python");
    await ensureReviewItem(u, "flashcard", s.cppCard.id);
    await ensureReviewItem(u, "flashcard", s.pyCard.id);
    await ensureReviewItem(u, "recognition", s.recog.id);
    // Created "now" (real time) => due now relative to a future reference time. Midday UTC, so a
    // learning step of a few minutes never crosses into the next day whatever time the suite runs.
    const ref = new Date(Math.ceil((Date.now() + DAY) / DAY) * DAY + DAY / 2);
    await recordReview(u, "problem", s.problem.id, "good", 0, "cpp", ref); // learning, due in minutes

    const all = await getReviewStats(u, undefined, { now: ref });
    expect(all.total).toBe(6);
    expect(all.dueNow).toBe(5);
    expect(all.dueToday).toBe(6);
    expect(all.byType.template).toEqual({ total: 2, due: 2 });
    expect(all.byType.problem).toEqual({ total: 1, due: 0 });
    expect(all.byType.flashcard).toEqual({ total: 2, due: 2 });
    expect(all.byState).toEqual({ new: 5, learning: 1, review: 0, relearning: 0 });
    expect(all.reviewedToday).toBe(1);

    const py = await getReviewStats(u, "python", { now: ref });
    expect(py.total).toBe(3); // template(py), flashcard(py), recognition
    expect(py.reviewedToday).toBe(0);
    expect(py.byType.problem.total).toBe(0);

    const tomorrow = await getReviewStats(u, undefined, { now: new Date(ref.getTime() + DAY) });
    expect(tomorrow.reviewedToday).toBe(0);
  });
});
