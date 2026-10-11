// OWNED BY: Problems session
import type { Metadata } from "next";

import { PageHeader } from "@/components/shared";
import { getProblemListRows } from "@/features/problems/list-queries";
import { filtersToQuery, parseProblemFilters } from "@/features/problems/list/filters";
import { ProblemList } from "@/features/problems/list/problem-list";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Problems" };

/**
 * /problems — the curated problem set with per-language status.
 * Deep-linkable filters: ?q=&list=&pattern=&difficulty=&status=&lang=&sort=&dir=
 * (e.g. /problems?pattern=two-pointers&status=due&lang=python). Without `lang`, status follows the
 * user's global language (useLanguage(), seeded from user_settings.preferred_language by the shell).
 */
export default async function ProblemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  const [rows, params] = await Promise.all([getProblemListRows(user.id), searchParams]);
  const initialFilters = parseProblemFilters(params);

  return (
    <>
      <PageHeader title="Problems" description="The curated problem set. Status is tracked per language." />
      {/* Remount on a real navigation to different filters (e.g. a deep link from another page). */}
      <ProblemList key={filtersToQuery(initialFilters)} rows={rows} initialFilters={initialFilters} />
    </>
  );
}
