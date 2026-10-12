"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { authUsers, profiles } from "@/db/schema";
import { isAdminEmail, requireAdmin } from "@/lib/auth";
import { createInvite, revokeInvite } from "@/lib/auth/invites";
import { removeMember } from "@/lib/auth/membership";
import { getSiteUrl } from "@/lib/auth/site-url";
import { toFieldErrors, type FieldErrors } from "@/lib/auth/validation";

const createInviteSchema = z.object({
  note: z.string().trim().max(200, "Keep the note under 200 characters."),
  email: z.union([z.literal(""), z.email("Enter a valid email or leave blank.")]),
  expiresInDays: z.coerce
    .number({ message: "Enter a number of days." })
    .int("Whole days only.")
    .min(1, "At least 1 day.")
    .max(90, "At most 90 days."),
});

export type CreateInviteState = { errors?: FieldErrors; link?: string; createdAt?: number };

/** Admin: creates an invite and returns its shareable link. */
export async function createInviteAction(
  _prev: CreateInviteState,
  formData: FormData,
): Promise<CreateInviteState> {
  const admin = await requireAdmin();
  const parsed = createInviteSchema.safeParse({
    note: String(formData.get("note") ?? ""),
    email: String(formData.get("email") ?? "").trim(),
    expiresInDays: formData.get("expiresInDays") || 14,
  });
  if (!parsed.success) return { errors: toFieldErrors(parsed.error) };

  const invite = await createInvite({
    createdBy: admin.id,
    note: parsed.data.note || null,
    email: parsed.data.email || null,
    expiresInDays: parsed.data.expiresInDays,
  });
  revalidatePath("/admin", "layout");
  return { link: `${await getSiteUrl()}/invite/${invite.token}`, createdAt: Date.now() };
}

export type AdminActionResult = { ok: true } | { ok: false; error: string };

/** Admin: revokes an unused invite. */
export async function revokeInviteAction(inviteId: string): Promise<AdminActionResult> {
  await requireAdmin();
  if (!z.uuid().safeParse(inviteId).success) return { ok: false, error: "Invalid invite." };
  const ok = await revokeInvite(inviteId);
  revalidatePath("/admin", "layout");
  return ok ? { ok: true } : { ok: false, error: "That invite was already used or doesn't exist." };
}

/**
 * Admin: removes a member by deleting their profile (all their data cascades).
 * Not allowed for yourself or other admins. Their Supabase auth user remains
 * but can't get back in without a new invite.
 */
export async function removeMemberAction(userId: string): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!z.uuid().safeParse(userId).success) return { ok: false, error: "Invalid member." };
  if (userId === admin.id) return { ok: false, error: "You can't remove yourself." };

  const [target] = await db
    .select({ isAdmin: profiles.isAdmin, email: authUsers.email })
    .from(profiles)
    .leftJoin(authUsers, eq(authUsers.id, profiles.userId))
    .where(eq(profiles.userId, userId))
    .limit(1);
  if (!target) return { ok: false, error: "Member not found." };
  // ADMIN_EMAILS is the source of truth; profiles.is_admin only re-syncs on that user's next request.
  if (target.isAdmin || isAdminEmail(target.email)) return { ok: false, error: "Admins can't be removed here." };

  await removeMember(userId);
  revalidatePath("/", "layout");
  return { ok: true };
}
