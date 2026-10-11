// OWNED BY: Mock interview session (feature 5 — mock assessments)
import type { Metadata } from "next";
import Link from "next/link";
import { TimerIcon } from "lucide-react";

import { formatDuration, LanguageBadge, PageHeader } from "@/components/shared";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { remainingSeconds } from "@/features/mock/core";
import { MockConfigForm } from "@/features/mock/mock-config-form";
import { MockHistoryList, MockScoreChart } from "@/features/mock/mock-history";
import { getActiveMock, getMockHistory, getProblemCounts, getRecentFinishedMocks } from "@/features/mock/queries";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Mock interview" };

const PAGE_SIZE = 10;

export default async function MockPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const user = await getCurrentUser();
  const { page: rawPage } = await searchParams;
  const parsedPage = Number.parseInt(Array.isArray(rawPage) ? rawPage[0] : (rawPage ?? "1"), 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 1000) : 1;

  const [counts, active, history, recent] = await Promise.all([
    getProblemCounts(user.id),
    getActiveMock(user.id),
    getMockHistory(user.id, { page, pageSize: PAGE_SIZE }),
    getRecentFinishedMocks(user.id, 20),
  ]);
  const activeRemaining = active ? remainingSeconds(active.startedAt, active.timeLimitMinutes, new Date()) : 0;

  return (
    <>
      <PageHeader
        title="Mock interview"
        description="Timed, interview-style sessions with unseen problems and a self-review at the end."
      />
      <div className="space-y-6">
        {active ? (
          <Alert data-testid="active-mock-banner">
            <TimerIcon />
            <AlertTitle className="flex flex-wrap items-center gap-2">
              Mock in progress <LanguageBadge language={active.language} />
            </AlertTitle>
            <AlertDescription>
              {activeRemaining > 0
                ? `${formatDuration(activeRemaining)} left · ${active.problemIds.length} problems`
                : "Time's up — open it to finish and see the debrief."}
            </AlertDescription>
            <AlertAction>
              <Button size="sm" asChild>
                <Link href={`/mock/${active.id}`}>Resume</Link>
              </Button>
            </AlertAction>
          </Alert>
        ) : null}
        <MockConfigForm counts={counts} />
        <MockScoreChart mocks={recent} />
        <MockHistoryList items={history.items} page={page} hasMore={history.hasMore} />
      </div>
    </>
  );
}
