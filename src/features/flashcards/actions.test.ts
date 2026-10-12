import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const auth = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => {
    if (!auth.userId) throw new Error("NEXT_REDIRECT /login");
    return { id: auth.userId, email: null, isAdmin: false, profile: {} };
  }),
}));

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { flashcards, reviewItems } from "@/db/schema";
import { createTestPattern, createTestUser, resetDb } from "@/test/db";
import {
  createFlashcardAction,
  deleteFlashcardAction,
  recordFlashcardReviewAction,
  updateFlashcardAction,
} from "./actions";

beforeEach(async () => {
  await resetDb(db);
  await db.delete(flashcards);
  auth.userId = "";
});

async function getCard(id: string) {
  const [row] = await db.select().from(flashcards).where(eq(flashcards.id, id));
  return row;
}

describe("flashcard actions", () => {
  it("create sets created_by to the session user and validates input", async () => {
    const me = await createTestUser(db);
    const pattern = await createTestPattern(db);
    auth.userId = me.userId;

    const res = await createFlashcardAction({
      deck: "syntax",
      language: "cpp",
      front: "reverse a string",
      back: "reverse(s.begin(), s.end());",
      patternId: pattern.id,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(await getCard(res.data.id)).toMatchObject({ createdBy: me.userId, language: "cpp", patternId: pattern.id });

    const bad = await createFlashcardAction({ deck: "syntax", front: "x", back: "y" });
    expect(bad).toMatchObject({ ok: false, fieldErrors: { language: expect.any(String) } });
    const bad2 = await createFlashcardAction({ deck: "trigger", language: "python", front: "x", back: "y" });
    expect(bad2.ok).toBe(false);
    const unknownPattern = await createFlashcardAction({
      deck: "trigger",
      front: "x",
      back: "y",
      patternId: crypto.randomUUID(),
    });
    expect(unknownPattern).toMatchObject({ ok: false, fieldErrors: { patternId: "Unknown pattern" } });
  });

  it("requires a signed-in user", async () => {
    await expect(createFlashcardAction({ deck: "trigger", front: "x", back: "y" })).rejects.toThrow(/login/);
  });

  it("edit / delete only the user's own cards", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const [theirs] = await db
      .insert(flashcards)
      .values({ deck: "trigger", front: "theirs", back: "b", createdBy: other.userId })
      .returning();
    const [seeded] = await db.insert(flashcards).values({ deck: "trigger", front: "seeded", back: "b" }).returning();

    auth.userId = me.userId;
    const created = await createFlashcardAction({ deck: "trigger", front: "mine", back: "b" });
    if (!created.ok) throw new Error("create failed");
    const mineId = created.data.id;

    const edit = { deck: "complexity", front: "edited", back: "b2" } as const;
    expect(await updateFlashcardAction({ id: mineId, ...edit })).toEqual({ ok: true });
    expect(await getCard(mineId)).toMatchObject({ deck: "complexity", front: "edited", createdBy: me.userId });

    expect((await updateFlashcardAction({ id: theirs.id, ...edit })).ok).toBe(false);
    expect((await updateFlashcardAction({ id: seeded.id, ...edit })).ok).toBe(false);
    expect((await getCard(theirs.id)).front).toBe("theirs");
    expect((await getCard(seeded.id)).front).toBe("seeded");

    expect((await deleteFlashcardAction({ id: theirs.id })).ok).toBe(false);
    expect((await deleteFlashcardAction({ id: seeded.id })).ok).toBe(false);
    expect(await getCard(theirs.id)).toBeDefined();
    expect(await getCard(seeded.id)).toBeDefined();

    expect((await recordFlashcardReviewAction({ cardId: mineId, rating: "good", durationMs: 1000 })).ok).toBe(true);
    expect(await db.select().from(reviewItems).where(eq(reviewItems.refId, mineId))).toHaveLength(1);
    expect(await deleteFlashcardAction({ id: mineId })).toEqual({ ok: true });
    expect(await getCard(mineId)).toBeUndefined();
    // Its review item goes with it (no orphan in review_items).
    expect(await db.select().from(reviewItems).where(eq(reviewItems.refId, mineId))).toHaveLength(0);
    expect((await deleteFlashcardAction({ id: "not-a-uuid" })).ok).toBe(false);
  });

  it("records reviews for visible cards only, without a language", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const [seeded] = await db
      .insert(flashcards)
      .values({ deck: "syntax", language: "python", front: "f", back: "b" })
      .returning();
    const [theirs] = await db
      .insert(flashcards)
      .values({ deck: "trigger", front: "t", back: "b", createdBy: other.userId })
      .returning();
    auth.userId = me.userId;

    const res = await recordFlashcardReviewAction({ cardId: seeded.id, rating: "good", durationMs: 4000 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.review.reps).toBe(1);
    const items = await db.select().from(reviewItems).where(eq(reviewItems.userId, me.userId));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ itemType: "flashcard", refId: seeded.id, language: null });

    expect(await recordFlashcardReviewAction({ cardId: theirs.id, rating: "good", durationMs: 1 })).toMatchObject({
      ok: false,
    });
    expect((await recordFlashcardReviewAction({ cardId: seeded.id, rating: "meh", durationMs: 1 })).ok).toBe(false);
  });
});
