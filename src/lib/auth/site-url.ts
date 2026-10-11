import "server-only";
import { headers } from "next/headers";

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * The public base URL (no trailing slash) used for auth redirects and invite
 * links. Prefers NEXT_PUBLIC_SITE_URL, then the request's host, then VERCEL_URL.
 */
export async function getSiteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return trimSlash(configured);

  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) {
      const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
      const proto = h.get("x-forwarded-proto") ?? (isLocal ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    // No request scope (e.g. a script) — fall through.
  }

  if (process.env.VERCEL_URL) return `https://${trimSlash(process.env.VERCEL_URL)}`;
  return "http://localhost:3000";
}
