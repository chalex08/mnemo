import { describe, expect, it } from "vitest";
import { safeNextPath } from "./redirect";
import {
  onboardingSchema,
  preferencesSchema,
  profileSettingsSchema,
  suggestUsername,
  toFieldErrors,
  validateUsername,
} from "./validation";

describe("validateUsername", () => {
  it("accepts valid names and lower-cases/trims", () => {
    expect(validateUsername("alex_99")).toEqual({ ok: true, username: "alex_99" });
    expect(validateUsername("  AlexC ")).toEqual({ ok: true, username: "alexc" });
  });

  it("enforces length", () => {
    expect(validateUsername("ab").ok).toBe(false);
    expect(validateUsername("a".repeat(20)).ok).toBe(true);
    expect(validateUsername("a".repeat(21)).ok).toBe(false);
  });

  it("rejects invalid characters", () => {
    for (const bad of ["alex-chen", "alex.chen", "alex chen", "álex", "al$x"]) {
      expect(validateUsername(bad).ok).toBe(false);
    }
  });

  it("rejects reserved and placeholder names", () => {
    for (const reserved of ["admin", "Settings", "api", "login", "mnemo"]) {
      expect(validateUsername(reserved)).toMatchObject({ ok: false, error: "That username is reserved." });
    }
    expect(validateUsername("me").ok).toBe(false);
    expect(validateUsername("user_1a2b3c4d").ok).toBe(false);
  });
});

describe("suggestUsername", () => {
  it("sanitises provider logins", () => {
    expect(suggestUsername("Alex-Chen")).toBe("alex_chen");
    expect(suggestUsername("--x--")).toBe("");
    expect(suggestUsername("admin")).toBe("");
    expect(suggestUsername(null)).toBe("");
    expect(suggestUsername("a".repeat(30))).toBe("a".repeat(20));
  });
});

describe("schemas", () => {
  it("parses onboarding input", () => {
    const r = onboardingSchema.safeParse({
      username: "Alex_C",
      displayName: "  Alex  ",
      bio: "   ",
      preferredLanguage: "python",
    });
    expect(r.success && r.data).toEqual({
      username: "alex_c",
      displayName: "Alex",
      bio: null,
      preferredLanguage: "python",
    });
  });

  it("reports field errors", () => {
    const r = onboardingSchema.safeParse({
      username: "x",
      displayName: "",
      bio: "b".repeat(281),
      preferredLanguage: "java",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const errors = toFieldErrors(r.error);
      expect(Object.keys(errors).sort()).toEqual(["bio", "displayName", "preferredLanguage", "username"]);
    }
  });

  it("normalises avatar URLs", () => {
    const base = { username: "alex", displayName: "Alex", bio: "" };
    expect(profileSettingsSchema.parse({ ...base, avatarUrl: "" }).avatarUrl).toBeNull();
    expect(profileSettingsSchema.parse({ ...base, avatarUrl: "https://x.y/a.png" }).avatarUrl).toBe("https://x.y/a.png");
    expect(profileSettingsSchema.safeParse({ ...base, avatarUrl: "javascript:alert(1)" }).success).toBe(false);
  });

  it("coerces and bounds preferences", () => {
    const ok = preferencesSchema.parse({
      preferredLanguage: "cpp",
      weeklyHoursTarget: "7",
      newFlashcardsPerDay: "20",
      problemTimerMinutes: "15",
      shareSolutionsWithFriends: true,
    });
    expect(ok.weeklyHoursTarget).toBe(7);
    expect(
      preferencesSchema.safeParse({ ...ok, problemTimerMinutes: "2" }).success,
    ).toBe(false);
    expect(preferencesSchema.safeParse({ ...ok, weeklyHoursTarget: "1.5" }).success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("allows relative paths", () => {
    expect(safeNextPath("/patterns/two-pointers?x=1")).toBe("/patterns/two-pointers?x=1");
  });

  it("rejects unsafe values", () => {
    for (const bad of [null, undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "evil", "/a\nb"]) {
      expect(safeNextPath(bad)).toBe("/today");
    }
    expect(safeNextPath("//evil", "")).toBe("");
  });
});
