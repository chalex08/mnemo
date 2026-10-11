/**
 * Per-user settings (one user_settings row per user, created lazily with defaults). Server-only.
 *
 * @example
 *   const settings = await getUserSettings(user.id);
 *   await updateUserSettings(user.id, { weeklyHoursTarget: 10 });
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import type { UserSettings } from "@/types";

/** Defaults applied when a user's settings row is first created (mirrors the column defaults). */
export const DEFAULT_SETTINGS = {
  preferredLanguage: "cpp",
  weeklyHoursTarget: 7,
  newFlashcardsPerDay: 20,
  problemTimerMinutes: 15,
  shareSolutionsWithFriends: true,
  timeZone: "UTC",
} as const satisfies Omit<UserSettings, "userId">;

/** True for an IANA time zone name the runtime knows (e.g. "Europe/London"). */
export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Validation for settings updates (all fields optional, unknown keys rejected). */
export const settingsPatchSchema = z
  .strictObject({
    preferredLanguage: z.enum(LANGUAGE_IDS as [Language, ...Language[]]),
    weeklyHoursTarget: z.int().min(0).max(80),
    newFlashcardsPerDay: z.int().min(0).max(200),
    problemTimerMinutes: z.int().min(1).max(180),
    shareSolutionsWithFriends: z.boolean(),
    timeZone: z.string().min(1).max(64).refine(isValidTimeZone, "Unknown time zone"),
  })
  .partial();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

/** Returns the user's settings, inserting the defaults on first call. */
export async function getUserSettings(userId: string): Promise<UserSettings> {
  const [existing] = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  if (existing) return existing;
  await db.insert(userSettings).values({ userId, ...DEFAULT_SETTINGS }).onConflictDoNothing();
  const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  if (!row) throw new Error("Failed to create user settings");
  return row;
}

/**
 * Validates `patch` with `settingsPatchSchema` (throws a ZodError on bad input) and saves it.
 * Returns the updated settings.
 */
export async function updateUserSettings(
  userId: string,
  patch: Partial<Omit<UserSettings, "userId">>,
): Promise<UserSettings> {
  const parsed = settingsPatchSchema.parse(patch);
  const current = await getUserSettings(userId);
  if (Object.keys(parsed).length === 0) return current;
  const [row] = await db.update(userSettings).set(parsed).where(eq(userSettings.userId, userId)).returning();
  return row;
}
