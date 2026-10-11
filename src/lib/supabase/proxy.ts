import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./env";

export type ProxySession = {
  /** Verified user id + email from the JWT, or null when signed out. */
  user: { id: string; email: string | null } | null;
  /** Signs the user out; the cleared cookies are carried by next()/redirect(). */
  signOut: () => Promise<void>;
  /** Continue to the route, forwarding any refreshed auth cookies. */
  next: () => NextResponse;
  /** Redirect (same origin), forwarding any refreshed auth cookies. */
  redirect: (pathWithQuery: string) => NextResponse;
};

/**
 * Refreshes the Supabase session cookie for this request (per the
 * @supabase/ssr Next.js pattern) and returns the verified user.
 * Only for use from src/proxy.ts.
 */
export async function updateSession(request: NextRequest): Promise<ProxySession> {
  const { url, anonKey } = getSupabaseConfig();
  let response = NextResponse.next({ request });
  let extraHeaders: Record<string, string> = {};

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // Make the new cookies visible to the route being rendered…
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        // …and send them back to the browser.
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        extraHeaders = { ...extraHeaders, ...headers };
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // IMPORTANT: run this before anything else — it refreshes expired tokens.
  // getClaims() verifies the JWT signature (never trust getSession() here).
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const user = claims?.sub
    ? { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null }
    : null;

  return {
    user,
    signOut: async () => {
      await supabase.auth.signOut();
    },
    next: () => response,
    redirect: (pathWithQuery) => {
      const redirect = NextResponse.redirect(new URL(pathWithQuery, request.url));
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      for (const [key, value] of Object.entries(extraHeaders)) redirect.headers.set(key, value);
      return redirect;
    },
  };
}
