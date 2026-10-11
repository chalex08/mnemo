import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { friendships } from "@/db/schema";
import { createTestUser, makeFriends, resetDb } from "@/test/db";
import {
  autoFriendInviter,
  cancelRequestFor,
  getFriendStatus,
  getFriendStatusMap,
  listFriends,
  listFriendships,
  listMembers,
  respondToRequestFor,
  sendFriendRequestFor,
  statusFromRow,
  unfriendFor,
} from "./friends";

beforeEach(() => resetDb(db));

async function pairRows() {
  return db.select().from(friendships);
}

describe("statusFromRow", () => {
  it("maps rows to the viewer's perspective", () => {
    const base = { id: "f1", requesterId: "a", addresseeId: "b", createdAt: new Date(), respondedAt: null };
    expect(statusFromRow("a", "a", null)).toEqual({ kind: "self" });
    expect(statusFromRow("a", "b", null)).toEqual({ kind: "none" });
    expect(statusFromRow("a", "b", { ...base, status: "declined" })).toEqual({ kind: "none" });
    expect(statusFromRow("a", "b", { ...base, status: "pending" })).toEqual({ kind: "outgoing", friendshipId: "f1" });
    expect(statusFromRow("b", "a", { ...base, status: "pending" })).toEqual({ kind: "incoming", friendshipId: "f1" });
    expect(statusFromRow("b", "a", { ...base, status: "accepted" })).toEqual({ kind: "friends", friendshipId: "f1" });
  });
});

describe("friend requests", () => {
  it("send creates a pending request: outgoing for the sender, incoming for the addressee", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);

    const status = await sendFriendRequestFor(a.userId, b.userId);
    expect(status.kind).toBe("outgoing");
    expect(await getFriendStatus(a.userId, b.userId)).toEqual(status);
    const theirs = await getFriendStatus(b.userId, a.userId);
    expect(theirs.kind).toBe("incoming");

    // Sending again is a no-op.
    expect(await sendFriendRequestFor(a.userId, b.userId)).toEqual(status);
    expect(await pairRows()).toHaveLength(1);
  });

  it("sending to someone who already requested you accepts their request", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await sendFriendRequestFor(a.userId, b.userId);

    const status = await sendFriendRequestFor(b.userId, a.userId);
    expect(status.kind).toBe("friends");
    expect((await getFriendStatus(a.userId, b.userId)).kind).toBe("friends");
    const rows = await pairRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "accepted", requesterId: a.userId });
    expect(rows[0].respondedAt).toBeInstanceOf(Date);
  });

  it("only the addressee can accept", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const stranger = await createTestUser(db);
    const sent = await sendFriendRequestFor(a.userId, b.userId);
    if (sent.kind !== "outgoing") throw new Error("expected outgoing");

    await expect(respondToRequestFor(a.userId, sent.friendshipId, true)).rejects.toThrow(/not found/i);
    await expect(respondToRequestFor(stranger.userId, sent.friendshipId, true)).rejects.toThrow(/not found/i);
    expect((await getFriendStatus(a.userId, b.userId)).kind).toBe("outgoing");

    expect(await respondToRequestFor(b.userId, sent.friendshipId, true)).toEqual({
      kind: "friends",
      friendshipId: sent.friendshipId,
    });
    // Already answered: can't respond again.
    await expect(respondToRequestFor(b.userId, sent.friendshipId, false)).rejects.toThrow(/not found/i);
  });

  it("only the addressee can decline; a declined request reads as none for both", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const sent = await sendFriendRequestFor(a.userId, b.userId);
    if (sent.kind !== "outgoing") throw new Error("expected outgoing");

    await expect(respondToRequestFor(a.userId, sent.friendshipId, false)).rejects.toThrow(/not found/i);
    expect(await respondToRequestFor(b.userId, sent.friendshipId, false)).toEqual({ kind: "none" });
    expect((await getFriendStatus(a.userId, b.userId)).kind).toBe("none");
    expect((await getFriendStatus(b.userId, a.userId)).kind).toBe("none");
    const [row] = await pairRows();
    expect(row.status).toBe("declined");
  });

  it("only the requester can cancel a pending request", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const sent = await sendFriendRequestFor(a.userId, b.userId);
    if (sent.kind !== "outgoing") throw new Error("expected outgoing");

    await expect(cancelRequestFor(b.userId, sent.friendshipId)).rejects.toThrow(/not found/i);
    expect(await pairRows()).toHaveLength(1);

    await cancelRequestFor(a.userId, sent.friendshipId);
    expect(await pairRows()).toHaveLength(0);
    expect((await getFriendStatus(a.userId, b.userId)).kind).toBe("none");
    await expect(cancelRequestFor(a.userId, sent.friendshipId)).rejects.toThrow(/not found/i);
  });

  it("can't cancel an accepted friendship", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await makeFriends(db, a.userId, b.userId);
    const status = await getFriendStatus(a.userId, b.userId);
    if (status.kind !== "friends") throw new Error("expected friends");
    await expect(cancelRequestFor(a.userId, status.friendshipId)).rejects.toThrow(/not found/i);
  });

  it("either side can send a fresh request after a decline", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const c = await createTestUser(db);
    await makeFriends(db, a.userId, b.userId, "declined");
    await makeFriends(db, a.userId, c.userId, "declined");

    // The original requester asks again.
    const again = await sendFriendRequestFor(a.userId, b.userId);
    expect(again.kind).toBe("outgoing");
    expect((await getFriendStatus(b.userId, a.userId)).kind).toBe("incoming");

    // The one who declined asks instead: the row flips direction.
    const flipped = await sendFriendRequestFor(c.userId, a.userId);
    expect(flipped.kind).toBe("outgoing");
    expect((await getFriendStatus(a.userId, c.userId)).kind).toBe("incoming");
    const [row] = await db.select().from(friendships).where(eq(friendships.addresseeId, a.userId));
    expect(row).toMatchObject({ requesterId: c.userId, status: "pending", respondedAt: null });

    expect(await pairRows()).toHaveLength(2);
  });

  it("refuses self-requests and non-members", async () => {
    const a = await createTestUser(db);
    const pending = await createTestUser(db, { onboarded: false });
    await expect(sendFriendRequestFor(a.userId, a.userId)).rejects.toThrow(/yourself/i);
    await expect(sendFriendRequestFor(a.userId, pending.userId)).rejects.toThrow(/not found/i);
    await expect(sendFriendRequestFor(a.userId, crypto.randomUUID())).rejects.toThrow(/not found/i);
    expect(await pairRows()).toHaveLength(0);
    expect(await getFriendStatus(a.userId, a.userId)).toEqual({ kind: "self" });
  });
});

describe("unfriendFor", () => {
  it("removes an accepted friendship from either side", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await makeFriends(db, a.userId, b.userId);
    await unfriendFor(b.userId, a.userId);
    expect(await pairRows()).toHaveLength(0);
    expect((await getFriendStatus(a.userId, b.userId)).kind).toBe("none");
  });

  it("leaves pending requests alone and is a no-op for strangers", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const c = await createTestUser(db);
    await makeFriends(db, a.userId, b.userId, "pending");
    await unfriendFor(a.userId, b.userId);
    await unfriendFor(a.userId, c.userId);
    expect(await pairRows()).toHaveLength(1);
    expect((await getFriendStatus(a.userId, b.userId)).kind).toBe("outgoing");
  });
});

describe("listFriendships / getFriendStatusMap", () => {
  it("buckets friends, incoming and outgoing requests, sorted by name, without declined rows", async () => {
    const me = await createTestUser(db, { displayName: "Me" });
    const zed = await createTestUser(db, { displayName: "Zed" });
    const amy = await createTestUser(db, { displayName: "Amy" });
    const inc = await createTestUser(db, { displayName: "Incoming" });
    const out = await createTestUser(db, { displayName: "Outgoing" });
    const nope = await createTestUser(db, { displayName: "Declined" });
    const other = await createTestUser(db, { displayName: "Other" });

    await makeFriends(db, me.userId, zed.userId); // I asked, accepted
    await makeFriends(db, amy.userId, me.userId); // they asked, accepted
    await makeFriends(db, inc.userId, me.userId, "pending");
    await makeFriends(db, me.userId, out.userId, "pending");
    await makeFriends(db, me.userId, nope.userId, "declined");
    await makeFriends(db, zed.userId, other.userId); // not mine

    const { friends, incoming, outgoing } = await listFriendships(me.userId);
    expect(friends.map((f) => f.displayName)).toEqual(["Amy", "Zed"]);
    expect(incoming.map((f) => f.userId)).toEqual([inc.userId]);
    expect(outgoing.map((f) => f.userId)).toEqual([out.userId]);
    for (const item of [...friends, ...incoming, ...outgoing]) {
      expect(item.friendshipId).toEqual(expect.any(String));
      expect(item.since).toBeInstanceOf(Date);
      expect(item.username).toEqual(expect.any(String));
    }

    expect((await listFriends(me.userId)).map((f) => f.userId)).toEqual([amy.userId, zed.userId]);

    const map = await getFriendStatusMap(me.userId);
    expect(map.get(zed.userId)?.kind).toBe("friends");
    expect(map.get(amy.userId)?.kind).toBe("friends");
    expect(map.get(inc.userId)?.kind).toBe("incoming");
    expect(map.get(out.userId)?.kind).toBe("outgoing");
    expect(map.get(nope.userId)?.kind).toBe("none");
    expect(map.has(other.userId)).toBe(false);
  });

  it("uses the response time as 'friends since' once accepted", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const sent = await sendFriendRequestFor(a.userId, b.userId);
    if (sent.kind !== "outgoing") throw new Error("expected outgoing");
    await db
      .update(friendships)
      .set({ createdAt: new Date("2026-01-01T00:00:00Z") })
      .where(eq(friendships.id, sent.friendshipId));
    await respondToRequestFor(b.userId, sent.friendshipId, true);

    const { friends } = await listFriendships(a.userId);
    expect(friends).toHaveLength(1);
    expect(friends[0].since.getTime()).toBeGreaterThan(new Date("2026-01-02T00:00:00Z").getTime());
  });
});

describe("listMembers", () => {
  it("lists onboarded members except me, sorted by display name", async () => {
    const me = await createTestUser(db, { displayName: "Me" });
    const bob = await createTestUser(db, { displayName: "Bob" });
    const ada = await createTestUser(db, { displayName: "Ada" });
    await createTestUser(db, { displayName: "Newbie", onboarded: false });

    const members = await listMembers(me.userId);
    expect(members.map((m) => m.userId)).toEqual([ada.userId, bob.userId]);
    expect(members[0]).toEqual({ userId: ada.userId, username: ada.username, displayName: "Ada", avatarUrl: null });
  });

  it("searches username and display name case-insensitively", async () => {
    const me = await createTestUser(db, { username: "searcher", displayName: "Grace Searcher" });
    const grace = await createTestUser(db, { username: "ghopper", displayName: "Grace Hopper" });
    const ada = await createTestUser(db, { username: "countess_ada", displayName: "Ada L" });
    await createTestUser(db, { username: "gracie_new", displayName: "Gracie", onboarded: false });

    expect((await listMembers(me.userId, "GRACE")).map((m) => m.userId)).toEqual([grace.userId]);
    expect((await listMembers(me.userId, "  ADA ")).map((m) => m.userId)).toEqual([ada.userId]);
    expect((await listMembers(me.userId, "hopp")).map((m) => m.userId)).toEqual([grace.userId]);
    expect(await listMembers(me.userId, "nobody")).toEqual([]);
    // LIKE wildcards are matched literally.
    expect((await listMembers(me.userId, "_")).map((m) => m.userId)).toEqual([ada.userId]);
    expect(await listMembers(me.userId, "%")).toEqual([]);
    // Blank search lists everyone.
    expect(await listMembers(me.userId, "   ")).toHaveLength(2);
  });

  it("respects the limit", async () => {
    const me = await createTestUser(db);
    for (let i = 0; i < 3; i++) await createTestUser(db);
    expect(await listMembers(me.userId, undefined, 2)).toHaveLength(2);
  });
});

describe("autoFriendInviter", () => {
  it("makes the new member and their inviter accepted friends, idempotently", async () => {
    const inviter = await createTestUser(db);
    const joiner = await createTestUser(db, { invitedBy: inviter.userId });

    expect(await autoFriendInviter(joiner.userId)).toBe(true);
    expect((await getFriendStatus(joiner.userId, inviter.userId)).kind).toBe("friends");
    const [row] = await pairRows();
    expect(row).toMatchObject({ requesterId: inviter.userId, addresseeId: joiner.userId, status: "accepted" });

    expect(await autoFriendInviter(joiner.userId)).toBe(true);
    expect(await pairRows()).toHaveLength(1);
  });

  it("upgrades an existing pending or declined row to accepted", async () => {
    const inviter = await createTestUser(db);
    const joiner = await createTestUser(db, { invitedBy: inviter.userId });
    await makeFriends(db, joiner.userId, inviter.userId, "pending");

    expect(await autoFriendInviter(joiner.userId)).toBe(true);
    const rows = await pairRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("accepted");
    expect(rows[0].respondedAt).toBeInstanceOf(Date);

    const inviter2 = await createTestUser(db);
    const joiner2 = await createTestUser(db, { invitedBy: inviter2.userId });
    await makeFriends(db, inviter2.userId, joiner2.userId, "declined");
    expect(await autoFriendInviter(joiner2.userId)).toBe(true);
    expect((await getFriendStatus(joiner2.userId, inviter2.userId)).kind).toBe("friends");
  });

  it("returns false without an inviter or for an unknown user", async () => {
    const loner = await createTestUser(db);
    expect(await autoFriendInviter(loner.userId)).toBe(false);
    expect(await autoFriendInviter(crypto.randomUUID())).toBe(false);
    // Inviter's profile has since been removed.
    const orphan = await createTestUser(db, { invitedBy: crypto.randomUUID() });
    expect(await autoFriendInviter(orphan.userId)).toBe(false);
    expect(await pairRows()).toHaveLength(0);
  });
});
