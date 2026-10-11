import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { createTestUser, makeFriends, resetDb } from "@/test/db";
import { areFriends, canViewUserData, getFriendIds } from "@/lib/social";
import { getActivityFeed, recordActivity, recordActivityOnce, toggleReaction, REACTION_EMOJIS } from "./index";

beforeEach(async () => {
  await resetDb(db);
});

describe("social helpers", () => {
  it("treats accepted friendships as symmetric and ignores pending/declined", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const c = await createTestUser(db);
    const d = await createTestUser(db);
    await makeFriends(db, a.userId, b.userId);
    await makeFriends(db, c.userId, a.userId);
    await makeFriends(db, a.userId, d.userId, "pending");

    expect(await areFriends(a.userId, b.userId)).toBe(true);
    expect(await areFriends(b.userId, a.userId)).toBe(true);
    expect(await areFriends(a.userId, c.userId)).toBe(true);
    expect(await areFriends(a.userId, d.userId)).toBe(false);
    expect(await areFriends(b.userId, c.userId)).toBe(false);
    expect(await areFriends(a.userId, a.userId)).toBe(false);

    expect((await getFriendIds(a.userId)).sort()).toEqual([b.userId, c.userId].sort());
    expect(await getFriendIds(d.userId)).toEqual([]);

    expect(await canViewUserData(a.userId, a.userId)).toBe(true);
    expect(await canViewUserData(b.userId, a.userId)).toBe(true);
    expect(await canViewUserData(d.userId, a.userId)).toBe(false);
  });

  it("rejects a duplicate friendship in the reverse direction", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await makeFriends(db, a.userId, b.userId);
    await expect(makeFriends(db, b.userId, a.userId)).rejects.toThrow();
  });
});

describe("activity", () => {
  it("records typed events and builds a feed of self + accepted friends", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    const pending = await createTestUser(db);
    const stranger = await createTestUser(db);
    await makeFriends(db, me.userId, friend.userId);
    await makeFriends(db, pending.userId, me.userId, "pending");

    const t0 = new Date("2026-01-01T00:00:00Z");
    const at = (min: number) => ({ createdAt: new Date(t0.getTime() + min * 60_000) });
    const e1 = await recordActivity(me.userId, "joined", { invitedBy: null }, at(0));
    const e2 = await recordActivity(
      friend.userId,
      "drill_completed",
      {
        drillId: crypto.randomUUID(),
        patternId: crypto.randomUUID(),
        slug: "two-pointers",
        name: "Two Pointers",
        language: "python",
        rating: "perfect",
        durationSeconds: 120,
      },
      at(1),
    );
    await recordActivity(pending.userId, "streak_milestone", { days: 7 }, at(2));
    await recordActivity(stranger.userId, "streak_milestone", { days: 7 }, at(3));
    expect(e1.type).toBe("joined");

    const feed = await getActivityFeed(me.userId);
    expect(feed.map((f) => f.id)).toEqual([e2.id, e1.id]);
    const first = feed[0];
    expect(first.author.username).toBe(friend.username);
    if (first.type === "drill_completed") expect(first.payload.rating).toBe("perfect");
    expect(first.reactions["🔥"]).toBe(0);
    expect(Object.keys(first.reactions)).toEqual([...REACTION_EMOJIS]);

    // Pagination
    const page2 = await getActivityFeed(me.userId, { limit: 1, before: feed[0].createdAt });
    expect(page2.map((f) => f.id)).toEqual([e1.id]);

    // Narrow to authors; strangers are dropped silently.
    const onlyFriend = await getActivityFeed(me.userId, { userIds: [friend.userId, stranger.userId] });
    expect(onlyFriend.map((f) => f.id)).toEqual([e2.id]);
    expect(await getActivityFeed(me.userId, { userIds: [stranger.userId] })).toEqual([]);
  });

  it("toggles reactions with permission checks", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    const stranger = await createTestUser(db);
    await makeFriends(db, me.userId, friend.userId);
    const ev = await recordActivity(friend.userId, "streak_milestone", { days: 30 });

    expect(await toggleReaction(me.userId, ev.id, "🔥")).toEqual({ reacted: true, count: 1 });
    expect(await toggleReaction(friend.userId, ev.id, "🔥")).toEqual({ reacted: true, count: 2 });
    await toggleReaction(me.userId, ev.id, "🧠");

    const [item] = await getActivityFeed(me.userId);
    expect(item.reactions["🔥"]).toBe(2);
    expect(item.reactions["🧠"]).toBe(1);
    expect(item.viewerReactions.sort()).toEqual(["🔥", "🧠"].sort());

    expect(await toggleReaction(me.userId, ev.id, "🔥")).toEqual({ reacted: false, count: 1 });

    await expect(toggleReaction(stranger.userId, ev.id, "🔥")).rejects.toThrow(/not found/);
    await expect(toggleReaction(me.userId, crypto.randomUUID(), "🔥")).rejects.toThrow(/not found/);
    // @ts-expect-error invalid emoji
    await expect(toggleReaction(me.userId, ev.id, "👍")).rejects.toThrow(/Invalid reaction/);
  });
});

describe("recordActivityOnce", () => {
  it("posts milestone events once, even when called concurrently", async () => {
    const a = await createTestUser(db);
    const results = await Promise.all([
      recordActivityOnce(a.userId, "streak_milestone", { days: 7 }),
      recordActivityOnce(a.userId, "streak_milestone", { days: 7 }),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await recordActivityOnce(a.userId, "streak_milestone", { days: 30 })).not.toBeNull();

    const tpl = { patternId: "p1", slug: "two-pointers", name: "Two Pointers" };
    expect(await recordActivityOnce(a.userId, "template_mastered", { ...tpl, language: "cpp" })).not.toBeNull();
    expect(await recordActivityOnce(a.userId, "template_mastered", { ...tpl, language: "cpp" })).toBeNull();
    expect(await recordActivityOnce(a.userId, "template_mastered", { ...tpl, language: "python" })).not.toBeNull();
    expect(await recordActivityOnce(a.userId, "pattern_mastered", tpl)).not.toBeNull();
    expect(await recordActivityOnce(a.userId, "pattern_mastered", tpl)).toBeNull();

    // Other users and ordinary events are unaffected.
    const b = await createTestUser(db);
    expect(await recordActivityOnce(b.userId, "streak_milestone", { days: 7 })).not.toBeNull();
    await recordActivity(a.userId, "joined", { invitedBy: null });
    await recordActivity(a.userId, "joined", { invitedBy: null });
  });
});
