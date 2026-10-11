import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { createTestUser, resetDb } from "@/test/db";
import { DEFAULT_SETTINGS, getUserSettings, updateUserSettings } from "./index";

beforeEach(async () => {
  await resetDb(db);
});

describe("settings", () => {
  it("creates defaults on first read and is idempotent", async () => {
    const u = await createTestUser(db);
    const a = await getUserSettings(u.userId);
    expect(a).toEqual({ userId: u.userId, ...DEFAULT_SETTINGS });
    const b = await getUserSettings(u.userId);
    expect(b).toEqual(a);
  });

  it("updates valid fields and rejects invalid input", async () => {
    const u = await createTestUser(db);
    const updated = await updateUserSettings(u.userId, { preferredLanguage: "python", weeklyHoursTarget: 10 });
    expect(updated.preferredLanguage).toBe("python");
    expect(updated.weeklyHoursTarget).toBe(10);
    expect(updated.problemTimerMinutes).toBe(15);
    expect(await updateUserSettings(u.userId, {})).toEqual(updated);

    await expect(updateUserSettings(u.userId, { weeklyHoursTarget: 81 })).rejects.toThrow();
    await expect(updateUserSettings(u.userId, { problemTimerMinutes: 0 })).rejects.toThrow();
    await expect(updateUserSettings(u.userId, { newFlashcardsPerDay: 2.5 })).rejects.toThrow();
    // @ts-expect-error invalid language
    await expect(updateUserSettings(u.userId, { preferredLanguage: "java" })).rejects.toThrow();
    // @ts-expect-error unknown key
    await expect(updateUserSettings(u.userId, { userId: "x" })).rejects.toThrow();
    expect((await getUserSettings(u.userId)).weeklyHoursTarget).toBe(10);
  });
});
