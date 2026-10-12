/**
 * The viewer's IANA time zone, used for "today", streaks and weekly buckets: user_settings.time_zone,
 * which the shell's <TimeZoneSync /> keeps in step with the browser. Falls back to UTC.
 */
import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";

/** True if `tz` is a time zone this runtime understands. */
export function isValidTimeZone(tz: string | undefined | null): tz is string {
  if (!tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The signed-in user's saved time zone, or "UTC". */
export async function getRequestTimeZone(): Promise<string> {
  const user = await getCurrentUser();
  const { timeZone } = await getUserSettings(user.id);
  return isValidTimeZone(timeZone) ? timeZone : "UTC";
}
