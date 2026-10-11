import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { createTestUser, makeFriends, resetDb } from "@/test/db";
import { recordActivity, REACTION_EMOJIS, toggleReaction } from "@/lib/activity";
import { getFeedPage, getReactors } from "./queries";
import { FEED_REACTIONS } from "./types";

beforeEach(async () => {
  await resetDb(db);
});

const t0 = new Date("2026-01-01T00:00:00Z");
const at = (min: number) => ({ createdAt: new Date(t0.getTime() + min * 60_000) });

describe("getFeedPage", () => {
  it("keeps FEED_REACTIONS in sync with REACTION_EMOJIS", () => {
    expect([...FEED_REACTIONS]).toEqual([...REACTION_EMOJIS]);
  });

  it("scopes to self + accepted friends, serialises and paginates", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    const stranger = await createTestUser(db);
    await makeFriends(db, me.userId, friend.userId);

    const e1 = await recordActivity(me.userId, "streak_milestone", { days: 7 }, at(0));
    const e2 = await recordActivity(friend.userId, "streak_milestone", { days: 8 }, at(1));
    const e3 = await recordActivity(friend.userId, "streak_milestone", { days: 9 }, at(2));
    await recordActivity(stranger.userId, "streak_milestone", { days: 10 }, at(3));

    const all = await getFeedPage(me.userId);
    expect(all.items.map((i) => i.id)).toEqual([e3.id, e2.id, e1.id]);
    expect(all.nextCursor).toBeNull();
    expect(typeof all.items[0].createdAt).toBe("string");
    expect(JSON.parse(JSON.stringify(all))).toEqual(all);

    const p1 = await getFeedPage(me.userId, { limit: 2 });
    expect(p1.items.map((i) => i.id)).toEqual([e3.id, e2.id]);
    expect(p1.nextCursor).toBe(at(1).createdAt.toISOString());
    const p2 = await getFeedPage(me.userId, { limit: 2, before: new Date(p1.nextCursor!) });
    expect(p2.items.map((i) => i.id)).toEqual([e1.id]);
    expect(p2.nextCursor).toBeNull();

    const onlyMe = await getFeedPage(me.userId, { userIds: [me.userId, stranger.userId] });
    expect(onlyMe.items.map((i) => i.id)).toEqual([e1.id]);
    expect(await getFeedPage(me.userId, { userIds: [stranger.userId] })).toEqual({ items: [], nextCursor: null });
  });

  it("lists who reacted per emoji", async () => {
    const me = await createTestUser(db, { displayName: "Me" });
    const ada = await createTestUser(db, { displayName: "Ada" });
    const grace = await createTestUser(db, { displayName: "Grace" });
    await makeFriends(db, me.userId, ada.userId);
    await makeFriends(db, me.userId, grace.userId);
    await makeFriends(db, ada.userId, grace.userId);
    const ev = await recordActivity(ada.userId, "streak_milestone", { days: 30 });
    const quiet = await recordActivity(ada.userId, "streak_milestone", { days: 31 });

    await toggleReaction(ada.userId, ev.id, "🔥");
    await toggleReaction(grace.userId, ev.id, "🔥");
    await toggleReaction(me.userId, ev.id, "🧠");

    const { items } = await getFeedPage(me.userId);
    const item = items.find((i) => i.id === ev.id)!;
    expect(item.reactors["🔥"]?.map((r) => r.displayName)).toEqual(["Ada", "Grace"]);
    expect(item.reactors["🧠"]).toEqual([{ userId: me.userId, username: me.username, displayName: "Me" }]);
    expect(item.reactors["👏"]).toBeUndefined();
    expect(item.reactions["🔥"]).toBe(2);
    expect(item.viewerReactions).toEqual(["🧠"]);
    expect(items.find((i) => i.id === quiet.id)!.reactors).toEqual({});

    const onlyFire = await getReactors([ev.id], "🔥");
    expect(Object.keys(onlyFire.get(ev.id) ?? {})).toEqual(["🔥"]);
  });

  it("resolves users referenced by challenge and joined payloads", async () => {
    const me = await createTestUser(db, { displayName: "Me" });
    const ada = await createTestUser(db, { displayName: "Ada" });
    await makeFriends(db, me.userId, ada.userId);
    const missing = crypto.randomUUID();
    const base = { challengeId: crypto.randomUUID(), problemId: crypto.randomUUID(), slug: "two-sum", title: "Two Sum" };

    const sent = await recordActivity(me.userId, "challenge_sent", { ...base, toUserId: ada.userId, language: null }, at(0));
    const done = await recordActivity(
      ada.userId,
      "challenge_completed",
      { ...base, fromUserId: me.userId, language: "cpp", outcome: "solved_clean", attemptId: crypto.randomUUID() },
      at(1),
    );
    const joined = await recordActivity(ada.userId, "joined", { invitedBy: me.userId }, at(2));
    const orphan = await recordActivity(ada.userId, "joined", { invitedBy: missing }, at(3));

    const { items } = await getFeedPage(me.userId);
    const byId = new Map(items.map((i) => [i.id, i]));
    expect(byId.get(sent.id)!.refs[ada.userId]?.displayName).toBe("Ada");
    expect(byId.get(done.id)!.refs[me.userId]?.displayName).toBe("Me");
    expect(byId.get(joined.id)!.refs[me.userId]?.username).toBe(me.username);
    expect(byId.get(orphan.id)!.refs).toEqual({});
  });
});
