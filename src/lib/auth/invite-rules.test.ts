import { describe, expect, it } from "vitest";
import type { Invite } from "@/types";
import { checkInvite, inviteStatus, isInviteInvalidReason, maskEmail } from "./invite-rules";

const NOW = new Date("2026-10-11T12:00:00Z");

function makeInvite(overrides: Partial<Invite> = {}): Invite {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    token: "tok",
    createdBy: "00000000-0000-0000-0000-0000000000aa",
    note: null,
    email: null,
    expiresAt: new Date("2026-10-20T00:00:00Z"),
    usedBy: null,
    usedAt: null,
    revoked: false,
    createdAt: new Date("2026-10-01T00:00:00Z"),
    ...overrides,
  };
}

describe("checkInvite", () => {
  it("accepts a fresh invite", () => {
    const invite = makeInvite();
    expect(checkInvite(invite, NOW)).toEqual({ ok: true, invite });
  });

  it("rejects missing invites", () => {
    expect(checkInvite(null, NOW)).toEqual({ ok: false, reason: "not_found" });
    expect(checkInvite(undefined, NOW)).toEqual({ ok: false, reason: "not_found" });
  });

  it("rejects revoked, used and expired invites (in that priority)", () => {
    const past = new Date("2026-10-01T00:00:00Z");
    expect(checkInvite(makeInvite({ revoked: true, usedAt: past, expiresAt: past }), NOW)).toMatchObject({ reason: "revoked" });
    expect(checkInvite(makeInvite({ usedBy: "u", usedAt: past, expiresAt: past }), NOW)).toMatchObject({ reason: "used" });
    expect(checkInvite(makeInvite({ usedAt: past }), NOW)).toMatchObject({ reason: "used" });
    expect(checkInvite(makeInvite({ expiresAt: past }), NOW)).toMatchObject({ reason: "expired" });
  });

  it("treats expiry exactly at now as expired", () => {
    expect(checkInvite(makeInvite({ expiresAt: NOW }), NOW)).toMatchObject({ reason: "expired" });
  });

  it("skips the email lock when email is undefined", () => {
    expect(checkInvite(makeInvite({ email: "a@example.com" }), NOW).ok).toBe(true);
  });

  it("enforces the email lock case-insensitively", () => {
    const invite = makeInvite({ email: "Alice@Example.com" });
    expect(checkInvite(invite, NOW, " alice@example.COM ").ok).toBe(true);
    expect(checkInvite(invite, NOW, "bob@example.com")).toEqual({ ok: false, reason: "email_mismatch" });
    expect(checkInvite(invite, NOW, null)).toEqual({ ok: false, reason: "email_mismatch" });
  });

  it("ignores the email argument for unlocked invites", () => {
    expect(checkInvite(makeInvite(), NOW, null).ok).toBe(true);
    expect(checkInvite(makeInvite(), NOW, "x@y.z").ok).toBe(true);
  });
});

describe("inviteStatus", () => {
  it("reports status", () => {
    const past = new Date("2026-10-01T00:00:00Z");
    expect(inviteStatus(makeInvite(), NOW)).toBe("active");
    expect(inviteStatus(makeInvite({ usedBy: "u", usedAt: past }), NOW)).toBe("used");
    expect(inviteStatus(makeInvite({ revoked: true }), NOW)).toBe("revoked");
    expect(inviteStatus(makeInvite({ expiresAt: past }), NOW)).toBe("expired");
  });
});

describe("maskEmail / isInviteInvalidReason", () => {
  it("masks the local part", () => {
    expect(maskEmail("alice@example.com")).toBe("a***@example.com");
    expect(maskEmail("not-an-email")).toBe("***");
  });

  it("recognises reason codes", () => {
    expect(isInviteInvalidReason("expired")).toBe(true);
    expect(isInviteInvalidReason("nope")).toBe(false);
    expect(isInviteInvalidReason(undefined)).toBe(false);
  });
});
