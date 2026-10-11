"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const COOKIE = "mnemo_tz";

/**
 * Stores the browser's time zone in the `mnemo_tz` cookie so server components can compute
 * "today" in local time. Refreshes the page once if the cookie was missing or stale.
 */
export function TimeZoneSync({ serverTimeZone }: { serverTimeZone: string }) {
  const router = useRouter();
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || tz === serverTimeZone) return;
    document.cookie = `${COOKIE}=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
    // Refresh at most once per tab, in case the server can't use this zone.
    try {
      if (sessionStorage.getItem(COOKIE) === tz) return;
      sessionStorage.setItem(COOKIE, tz);
    } catch {
      return;
    }
    router.refresh();
  }, [router, serverTimeZone]);
  return null;
}
