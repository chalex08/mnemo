import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./env";

/**
 * Supabase client for Client Components. Mnemo does almost all auth work on
 * the server (server actions + /auth/callback), so this is rarely needed.
 */
export function createClient() {
  const { url, anonKey } = getSupabaseConfig();
  return createBrowserClient(url, anonKey);
}
