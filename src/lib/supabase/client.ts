import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client for Client Components. Mnemo does almost all auth work on
 * the server (server actions + /auth/callback), so this is rarely needed.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
