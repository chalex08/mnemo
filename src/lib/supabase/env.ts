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
  return { url, anonKey };
}
