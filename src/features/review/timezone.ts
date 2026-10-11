/**
 * The viewer's IANA time zone, used for "today", streaks and weekly buckets.
 *
 * There is no time-zone column in user_settings, so the browser reports its zone through the
 * `mnemo_tz` cookie (set by <TimeZoneSync />) and the server reads it here. Falls back to UTC.
 */
import "server-only";
import { cookies } from "next/headers";

export const TIME_ZONE_COOKIE = "mnemo_tz";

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

/** The request's time zone from the `mnemo_tz` cookie, or "UTC". */
export async function getRequestTimeZone(): Promise<string> {
  const value = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  const tz = value ? decodeURIComponent(value) : undefined;
  return isValidTimeZone(tz) ? tz : "UTC";
}
