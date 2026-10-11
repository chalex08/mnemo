// OWNED BY: Mistakes session
import type { Metadata } from "next";
import { BugIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { getCurrentUser } from "@/lib/auth";
import { LogMistakeDialog } from "@/features/mistakes/components/log-mistake-dialog";
import { MistakeCharts } from "@/features/mistakes/components/mistake-charts";
import { MistakeFilters } from "@/features/mistakes/components/mistake-filters";
import { MistakeList } from "@/features/mistakes/components/mistake-list";
import { TopFailureModes } from "@/features/mistakes/components/top-failure-modes";
import { parseMistakeFilters } from "@/features/mistakes/filters";
import { getPatternOptions, listMistakes } from "@/features/mistakes/queries";
import { getMistakeStats } from "@/features/mistakes/stats";

export const metadata: Metadata = { title: "Mistakes" };

export default async function MistakesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  const filters = parseMistakeFilters(await searchParams);
  const now = new Date();
  const [stats, page, patterns] = await Promise.all([
    getMistakeStats(user.id, now),
    listMistakes(user.id, filters),
    getPatternOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="Mistakes"
        description="Your private mistake log — spot the failure modes that keep coming back."
        actions={<LogMistakeDialog patterns={patterns} />}
      />

      {stats.total === 0 ? (
        <EmptyState
          icon={BugIcon}
          title="No mistakes logged yet"
          description="Log one whenever a problem bites you — an off-by-one, a missed signal, a syntax slip. Patterns emerge fast."
        />
      ) : (
        <div className="flex flex-col gap-8">
          <section aria-labelledby="top-modes-heading" className="flex flex-col gap-3">
            <h2 id="top-modes-heading" className="text-lg font-semibold">
              Top failure modes <span className="text-sm font-normal text-muted-foreground">· last 30 days</span>
            </h2>
            <TopFailureModes modes={stats.topFailureModes} />
          </section>

          <section aria-labelledby="charts-heading" className="flex flex-col gap-3">
            <h2 id="charts-heading" className="text-lg font-semibold">
              Breakdown
            </h2>
            <MistakeCharts stats={stats} />
          </section>

          <section aria-labelledby="log-heading" className="flex flex-col gap-3">
            <h2 id="log-heading" className="text-lg font-semibold">
              Log <span className="text-sm font-normal text-muted-foreground">· {stats.total} total</span>
            </h2>
            <MistakeFilters filters={filters} patterns={patterns} />
            <MistakeList page={page} filters={filters} now={now} />
          </section>
        </div>
      )}
    </>
  );
}
