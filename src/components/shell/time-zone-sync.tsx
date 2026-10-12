"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { setTimeZoneAction } from "@/lib/settings/actions";

const SESSION_KEY = "mnemo_tz";

/**
 * Mounted once by the (app) layout. Saves the browser's IANA time zone to
 * user_settings.time_zone when it differs from what the server has, then refreshes once so
 * "today", streaks and weekly totals use local days everywhere.
 */
export function TimeZoneSync({ serverTimeZone }: { serverTimeZone: string }) {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || tz === serverTimeZone) return;
    // At most once per tab, in case the server rejects this zone.
    try {
      if (sessionStorage.getItem(SESSION_KEY) === tz) return;
      sessionStorage.setItem(SESSION_KEY, tz);
    } catch {
      // Storage unavailable: still try once for this mount.
    }
    setTimeZoneAction(tz)
      .then((saved) => {
        if (saved) router.refresh();
      })
      .catch(() => undefined);
  }, [router, serverTimeZone]);
  return null;
}
