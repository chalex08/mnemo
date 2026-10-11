import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import { createTestDb, createTestUser, type TestDb } from "@/test/db";
import {
  endStudySessionFor,
  MAX_SESSION_MINUTES,
  sessionMinutes,
  startStudySessionFor,
  type DbClient,
} from "./core";

let db: TestDb;
let client: DbClient;
beforeAll(async () => {
  db = await createTestDb();
  client = db;
});

const T0 = new Date("2026-05-01T10:00:00Z");
const plusMin = (m: number) => new Date(T0.getTime() + m * 60_000);

describe("study sessions", () => {
  it("rounds and caps minutes", () => {
    expect(sessionMinutes(T0, plusMin(0.4))).toBe(0);
    expect(sessionMinutes(T0, plusMin(12.6))).toBe(13);
    expect(sessionMinutes(T0, plusMin(-5))).toBe(0);
    expect(sessionMinutes(T0, plusMin(1000))).toBe(MAX_SESSION_MINUTES);
  });

  it("starts and ends a session, idempotently, bumping last_active_at", async () => {
    const u = await createTestUser(db);
    const started = await startStudySessionFor(client, u.userId, "review", T0);
    expect(started.startedAt.getTime()).toBe(T0.getTime());
    const [p1] = await db.select().from(profiles).where(eq(profiles.userId, u.userId));
    expect(p1.lastActiveAt.getTime()).toBe(T0.getTime());

    const ended = await endStudySessionFor(client, u.userId, started.id, plusMin(25.2));
    expect(ended.minutes).toBe(25);
    expect(ended.endedAt?.getTime()).toBe(plusMin(25.2).getTime());
    const again = await endStudySessionFor(client, u.userId, started.id, plusMin(90));
    expect(again).toEqual(ended);
    const [p2] = await db.select().from(profiles).where(eq(profiles.userId, u.userId));
    expect(p2.lastActiveAt.getTime()).toBe(plusMin(25.2).getTime());
  });

  it("caps runaway sessions", async () => {
    const u = await createTestUser(db);
    const s = await startStudySessionFor(client, u.userId, "mock", T0);
    const ended = await endStudySessionFor(client, u.userId, s.id, plusMin(60 * 24));
    expect(ended.minutes).toBe(MAX_SESSION_MINUTES);
    expect(ended.endedAt?.getTime()).toBe(plusMin(MAX_SESSION_MINUTES).getTime());
  });

  it("refuses other users' sessions", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const s = await startStudySessionFor(client, a.userId, "drill", T0);
    await expect(endStudySessionFor(client, b.userId, s.id, plusMin(5))).rejects.toThrow(/not found/);
    await expect(endStudySessionFor(client, a.userId, crypto.randomUUID())).rejects.toThrow(/not found/);
  });
});
