/**
 * Supabase public configuration. Both values are safe to expose to the browser
 * (the anon / publishable key only identifies the project; we never use a
 * service-role key). `process.env.NEXT_PUBLIC_*` must be referenced literally
 * so Next.js can inline them into client bundles.
 */
export function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set",
    );
  }
  return { url: normalizeSupabaseUrl(url), anonKey };
}

/**
 * Reduces the configured URL to the project origin. A common copy-paste
 * mistake is the REST endpoint (`https://<ref>.supabase.co/rest/v1/`), which
 * makes auth requests hit `/rest/v1/auth/v1/...` and fail with
 * "No API key found in request".
 */
export function normalizeSupabaseUrl(url: string): string {
  try {
    return new URL(url.trim()).origin;
  } catch {
    throw new Error(
      `NEXT_PUBLIC_SUPABASE_URL is not a valid URL (expected https://<project-ref>.supabase.co)`,
    );
  }
}
