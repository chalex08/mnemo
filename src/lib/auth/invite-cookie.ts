import "server-only";
import { cookies } from "next/headers";

/** Name of the short-lived cookie holding a pending invite token. */
export const INVITE_COOKIE = "mnemo_invite";
const MAX_AGE_SECONDS = 30 * 60;

/** Stores the invite token until the user finishes signing in (30 min). Actions/route handlers only. */
export async function setInviteCookie(token: string): Promise<void> {
  (await cookies()).set(INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** The pending invite token, if any. */
export async function getInviteCookie(): Promise<string | null> {
  return (await cookies()).get(INVITE_COOKIE)?.value ?? null;
}

/** Removes the pending invite token. Actions/route handlers only. */
export async function clearInviteCookie(): Promise<void> {
  (await cookies()).delete({ name: INVITE_COOKIE, path: "/" });
}
