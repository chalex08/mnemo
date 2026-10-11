/**
 * Shared profile/preferences validation for /onboarding and /settings.
 * Client- and server-safe (no server-only imports).
 */
import { z } from "zod";
import { LANGUAGE_IDS, type Language } from "@/lib/language";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const USERNAME_PATTERN = /^[a-z0-9_]+$/;

/** Names that would collide with routes or look official. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "admin", "administrator", "root", "system", "support", "help", "mod", "moderator",
  "settings", "api", "auth", "login", "logout", "signin", "signup", "register",
  "onboarding", "invite", "invites", "invite_only", "me", "you", "user", "users", "u",
  "mnemo", "today", "patterns", "drills", "problems", "sprints", "flashcards", "mock",
  "mistakes", "dashboard", "friends", "feed", "leaderboard", "challenges", "profile",
  "null", "undefined", "anonymous", "everyone", "staff", "team",
]);

/** Trim + lowercase; what we store. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export type UsernameCheck = { ok: true; username: string } | { ok: false; error: string };

/**
 * Pure username rules: 3–20 chars of [a-z0-9_] (input is lower-cased first),
 * not reserved, and not the auto-generated `user_xxxxxxxx` shape.
 */
export function validateUsername(raw: string): UsernameCheck {
  const username = normalizeUsername(raw);
  if (username.length < USERNAME_MIN) {
    return { ok: false, error: `Username must be at least ${USERNAME_MIN} characters.` };
  }
  if (username.length > USERNAME_MAX) {
    return { ok: false, error: `Username must be at most ${USERNAME_MAX} characters.` };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return { ok: false, error: "Use only lowercase letters, numbers and underscores." };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { ok: false, error: "That username is reserved." };
  }
  if (/^user_[0-9a-f]{8}$/.test(username)) {
    return { ok: false, error: "Pick something more personal than the placeholder name." };
  }
  return { ok: true, username };
}

/**
 * Turns e.g. a GitHub login ("Alex-Chen") into a username suggestion
 * ("alex_chen"), or "" if nothing valid can be made.
 */
export function suggestUsername(source: string | null | undefined): string {
  if (!source) return "";
  const s = source
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, USERNAME_MAX);
  return validateUsername(s).ok ? s : "";
}

// --- zod schemas -----------------------------------------------------------

export const usernameSchema = z.string().superRefine((value, ctx) => {
  const result = validateUsername(value);
  if (!result.ok) ctx.addIssue({ code: "custom", message: result.error });
}).transform(normalizeUsername);

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Display name is required.")
  .max(50, "Display name must be at most 50 characters.");

/** Optional bio; blank → null. */
export const bioSchema = z
  .string()
  .trim()
  .max(280, "Bio must be at most 280 characters.")
  .transform((v) => (v === "" ? null : v));

/** Optional http(s) avatar URL; blank → null (= use the default avatar). */
export const avatarUrlSchema = z
  .string()
  .trim()
  .max(500, "URL is too long.")
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a full http(s) URL.")
  .transform((v) => (v === "" ? null : v));

export const languageSchema = z.enum(LANGUAGE_IDS as [Language, ...Language[]], {
  message: "Pick C++ or Python.",
});

export const onboardingSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  bio: bioSchema,
  preferredLanguage: languageSchema,
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const profileSettingsSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  bio: bioSchema,
  avatarUrl: avatarUrlSchema,
});
export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;

export const preferencesSchema = z.object({
  preferredLanguage: languageSchema,
  weeklyHoursTarget: z.coerce
    .number({ message: "Enter a number." })
    .int("Whole hours only.")
    .min(1, "At least 1 hour.")
    .max(80, "At most 80 hours."),
  newFlashcardsPerDay: z.coerce
    .number({ message: "Enter a number." })
    .int("Whole numbers only.")
    .min(0, "Can't be negative.")
    .max(200, "At most 200 per day."),
  problemTimerMinutes: z.coerce
    .number({ message: "Enter a number." })
    .int("Whole minutes only.")
    .min(5, "At least 5 minutes.")
    .max(180, "At most 180 minutes."),
  shareSolutionsWithFriends: z.boolean(),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

/** Field → first error message, for form state. */
export type FieldErrors = Partial<Record<string, string>>;

/** Collapses a zod error into one message per top-level field. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
