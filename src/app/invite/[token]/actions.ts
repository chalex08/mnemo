"use server";

import { redirect } from "next/navigation";
import { setInviteCookie } from "@/lib/auth/invite-cookie";
import { validateInvite } from "@/lib/auth/invites";

/**
 * Public (signed-out) action: re-validates the invite, stores it in the
 * short-lived `mnemo_invite` cookie and sends the visitor to sign in.
 * The email lock is enforced later in /auth/callback.
 */
export async function acceptInviteAction(token: string): Promise<void> {
  const result = await validateInvite(token);
  if (!result.ok) redirect(`/invite/${encodeURIComponent(token)}`);
  await setInviteCookie(token);
  redirect("/login?invite=1");
}
