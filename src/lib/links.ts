/**
 * Links into feature pages that carry context in the query string. Client- and server-safe.
 * Every entry point to a problem (/today, the session builder, challenges, the feed, profiles)
 * builds its link here so /problems/[slug] can rely on the same parameters:
 *   ?language=cpp|python   open the attempt in that language (default: the global language)
 *   ?challenge=<id>        show the challenge banner for that challenge
 *   ?from=today            show "Back to Today"
 */
import type { Language } from "@/lib/language";

export type ProblemLinkOptions = {
  language?: Language | null;
  challengeId?: string | null;
  from?: "today" | null;
};

export function problemHref(slug: string, opts: ProblemLinkOptions = {}): string {
  const params = new URLSearchParams();
  if (opts.language) params.set("language", opts.language);
  if (opts.challengeId) params.set("challenge", opts.challengeId);
  if (opts.from) params.set("from", opts.from);
  const query = params.toString();
  return `/problems/${encodeURIComponent(slug)}${query ? `?${query}` : ""}`;
}
