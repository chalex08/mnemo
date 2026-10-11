/**
 * Returns `next` if it is a safe same-origin relative path ("/foo?x=1"),
 * otherwise `fallback`. Rejects absolute URLs, protocol-relative ("//evil"),
 * backslash tricks ("/\\evil") and control characters.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/today"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\\]/.test(next)) return fallback;
  if (next.length > 512) return fallback;
  return next;
}
