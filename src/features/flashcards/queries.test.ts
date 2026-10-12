import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { flashcards, reviewItems } from "@/db/schema";
import { recordReview } from "@/lib/srs";
import { createTestUser, resetDb } from "@/test/db";
import type { FlashcardDeck, Language } from "@/types";
import {
  browseFlashcards,
  countNewIntroducedToday,
  getDeckOverview,
  getStudyQueue,
  getVisibleFlashcard,
  getVisibleFlashcardsByIds,
} from "./queries";

const DAY = 86_400_000;

async function card(deck: FlashcardDeck, opts: { language?: Language; createdBy?: string; front?: string } = {}) {
  const [row] = await db
    .insert(flashcards)
    .values({
      deck,
      language: opts.language ?? null,
      front: opts.front ?? `${deck} ${crypto.randomUUID().slice(0, 6)}`,
      back: "back",
      createdBy: opts.createdBy ?? null,
    })
    .returning();
  return row;
}

beforeEach(async () => {
  await resetDb(db);
  await db.delete(flashcards); // seeded cards (created_by null) aren't removed by resetDb
});

describe("visibility", () => {
  it("shows seeded + own cards, never other users' private cards", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const seeded = await card("trigger");
    const mine = await card("trigger", { createdBy: me.userId });
    const theirs = await card("trigger", { createdBy: other.userId, front: "secret other card" });

    expect(await getVisibleFlashcard(me.userId, seeded.id)).toMatchObject({ id: seeded.id, mine: false });
    expect(await getVisibleFlashcard(me.userId, mine.id)).toMatchObject({ id: mine.id, mine: true });
    expect(await getVisibleFlashcard(me.userId, theirs.id)).toBeNull();

    const byIds = await getVisibleFlashcardsByIds(me.userId, [seeded.id, mine.id, theirs.id]);
    expect(byIds.map((c) => c.id).sort()).toEqual([seeded.id, mine.id].sort());

    const browse = await browseFlashcards(me.userId, { q: "", deck: "all", lang: "all", mine: false, page: 1 });
    expect(browse.total).toBe(2);
    expect(browse.items[0].id).toBe(mine.id); // own cards first
    const search = await browseFlashcards(me.userId, { q: "secret", deck: "all", lang: "all", mine: false, page: 1 });
    expect(search.total).toBe(0);

    const overview = await getDeckOverview(me.userId);
    expect(overview.trigger.total).toBe(2);

    const queue = await getStudyQueue(me.userId, { deck: "all", language: null, newPerDay: 50 });
    expect(queue.cards.map((c) => c.id)).not.toContain(theirs.id);
    expect(queue.cards).toHaveLength(2);
  });

  it("browse filters by deck, language, mine and search, with pagination", async () => {
    const me = await createTestUser(db);
    await card("syntax", { language: "cpp", front: "sort a vector" });
    await card("syntax", { language: "python", front: "Max-heap with heapq" });
    await card("complexity", { front: "Heap push cost" });
    await card("trigger", { createdBy: me.userId, front: "100% sure" });
    const all = { q: "", deck: "all", lang: "all", mine: false, page: 1 } as const;

    expect((await browseFlashcards(me.userId, { ...all, lang: "cpp" })).total).toBe(1);
    expect((await browseFlashcards(me.userId, { ...all, lang: "neutral" })).total).toBe(2);
    expect((await browseFlashcards(me.userId, { ...all, deck: "syntax" })).total).toBe(2);
    expect((await browseFlashcards(me.userId, { ...all, mine: true })).total).toBe(1);
    expect((await browseFlashcards(me.userId, { ...all, q: "HEAP" })).total).toBe(2); // case-insensitive
    expect((await browseFlashcards(me.userId, { ...all, q: "%" })).total).toBe(1); // literal %

    const page2 = await browseFlashcards(me.userId, { ...all, page: 2 }, 3);
    expect(page2).toMatchObject({ total: 4, page: 2, pageCount: 2 });
    expect(page2.items).toHaveLength(1);
    const clamped = await browseFlashcards(me.userId, { ...all, page: 99 }, 3);
    expect(clamped.page).toBe(2);
  });
});

describe("study queue", () => {
  it("puts due cards first (oldest due first), then new cards", async () => {
    const me = await createTestUser(db);
    const a = await card("trigger", { front: "a" });
    const b = await card("trigger", { front: "b" });
    await card("trigger", { front: "c-new" });
    const notDue = await card("trigger", { front: "d-not-due" });
    const now = Date.now();
    // b reviewed earlier than a -> due earlier
    await recordReview(me.userId, "flashcard", b.id, "again", 1000, undefined, new Date(now - 3 * DAY));
    await recordReview(me.userId, "flashcard", a.id, "again", 1000, undefined, new Date(now - 2 * DAY));
    await recordReview(me.userId, "flashcard", notDue.id, "easy", 1000);

    const queue = await getStudyQueue(me.userId, { deck: "trigger", language: null, newPerDay: 20 });
    expect(queue.cards.map((c) => c.front)).toEqual(["b", "a", "c-new"]);
    expect(queue.cards[0]).toMatchObject({ isNew: false });
    expect(queue.cards[0].review).not.toBeNull();
    expect(queue.cards[2]).toMatchObject({ isNew: true, review: null });
    expect(queue).toMatchObject({ dueCount: 2, newCount: 1 });
  });

  it("caps new cards at newFlashcardsPerDay minus those introduced today", async () => {
    const me = await createTestUser(db);
    const cards = [];
    for (let i = 0; i < 6; i++) cards.push(await card("complexity", { front: `card ${i}` }));

    expect((await getStudyQueue(me.userId, { deck: "complexity", language: null, newPerDay: 4 })).newCount).toBe(4);

    // Introduce 3 today (rated "easy" so they're not due again).
    for (const c of cards.slice(0, 3)) await recordReview(me.userId, "flashcard", c.id, "easy", 1000);
    expect(await countNewIntroducedToday(me.userId)).toBe(3);
    const q1 = await getStudyQueue(me.userId, { deck: "complexity", language: null, newPerDay: 4 });
    expect(q1).toMatchObject({ newCount: 1, newAllowance: 1, introducedToday: 3, dueCount: 0 });

    // Over the cap -> no new cards at all.
    const q2 = await getStudyQueue(me.userId, { deck: "complexity", language: null, newPerDay: 2 });
    expect(q2.newCount).toBe(0);

    // Cards introduced yesterday don't count against today's cap.
    await db
      .update(reviewItems)
      .set({ createdAt: new Date(Date.now() - 2 * DAY) })
      .where(eq(reviewItems.userId, me.userId));
    expect(await countNewIntroducedToday(me.userId)).toBe(0);
    const q3 = await getStudyQueue(me.userId, { deck: "complexity", language: null, newPerDay: 2 });
    expect(q3.newCount).toBe(2);

    // includeNew=false -> due only
    expect((await getStudyQueue(me.userId, { deck: "complexity", language: null, newPerDay: 4, includeNew: false })).newCount).toBe(0);
  });

  it("filters by deck and language", async () => {
    const me = await createTestUser(db);
    const cpp = await card("syntax", { language: "cpp" });
    const py = await card("syntax", { language: "python" });
    const trig = await card("trigger");
    const ids = async (deck: "syntax" | "all" | "trigger", language: Language | null) =>
      (await getStudyQueue(me.userId, { deck, language, newPerDay: 50 })).cards.map((c) => c.id).sort();

    expect(await ids("syntax", "cpp")).toEqual([cpp.id]);
    expect(await ids("syntax", null)).toEqual([cpp.id, py.id].sort());
    expect(await ids("all", "python")).toEqual([py.id, trig.id].sort());
    expect(await ids("trigger", null)).toEqual([trig.id]);

    // Due syntax card in the other language is excluded too.
    await recordReview(me.userId, "flashcard", py.id, "again", 0, undefined, new Date(Date.now() - DAY));
    const q = await getStudyQueue(me.userId, { deck: "syntax", language: "cpp", newPerDay: 50 });
    expect(q.cards.map((c) => c.id)).toEqual([cpp.id]);
  });

  it("only my cards with mine=true", async () => {
    const me = await createTestUser(db);
    await card("trigger");
    const mine = await card("trigger", { createdBy: me.userId });
    const q = await getStudyQueue(me.userId, { deck: "all", language: null, mine: true, newPerDay: 50 });
    expect(q.cards.map((c) => c.id)).toEqual([mine.id]);
  });
});

describe("deck overview", () => {
  it("counts total / due / unseen per deck", async () => {
    const me = await createTestUser(db);
    const cpp1 = await card("syntax", { language: "cpp" });
    await card("syntax", { language: "cpp" });
    const py = await card("syntax", { language: "python" });
    await card("trigger");
    await recordReview(me.userId, "flashcard", cpp1.id, "again", 0, undefined, new Date(Date.now() - DAY));
    await recordReview(me.userId, "flashcard", py.id, "easy", 0);

    const o = await getDeckOverview(me.userId);
    expect(o.syntax.cpp).toEqual({ total: 2, due: 1, unseen: 1 });
    expect(o.syntax.python).toEqual({ total: 1, due: 0, unseen: 0 });
    expect(o.syntax.python2).toEqual({ total: 0, due: 0, unseen: 0 });
    expect(o.trigger).toEqual({ total: 1, due: 0, unseen: 1 });
    expect(o.complexity).toEqual({ total: 0, due: 0, unseen: 0 });
    expect(o.all).toEqual({ total: 4, due: 1, unseen: 2 });
    // sanity: nothing leaked into review_items for other users
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(reviewItems);
    expect(n).toBe(2);
  });
});
