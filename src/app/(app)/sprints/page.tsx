// OWNED BY: Sprints session
import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3Icon, ZapIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SprintApp } from "@/features/sprints/components/sprint-app";
import { ConfusionMap } from "@/features/sprints/components/confusion-map";
import { FriendsBestList, SprintStatsSummary } from "@/features/sprints/components/stats-panels";
import { countRecognitionItems, getSprintPatternOptions } from "@/features/sprints/queries";
import { getConfusionPairs, getFriendsBestSprints, getSprintStats } from "@/features/sprints/stats";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sprints" };

export default async function SprintsPage() {
  const user = await getCurrentUser();
  // Sequential on purpose: the shared DB pool hangs with >5 concurrent queries.
  const patternOptions = await getSprintPatternOptions();
  const totalItems = await countRecognitionItems();
  const friendsBest = await getFriendsBestSprints(user.id);
  const stats = await getSprintStats(user.id);
  const confusions = await getConfusionPairs(user.id, { limit: 5 });

  const header = (
    <PageHeader
      title="Sprints"
      description="Timed recognition: see a scenario, name the pattern and its complexity, beat the clock."
      actions={
        <Button variant="outline" size="sm" asChild>
          <Link href="/sprints/stats">
            <BarChart3Icon data-icon="inline-start" />
            My stats
          </Link>
        </Button>
      }
    />
  );

  if (totalItems === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={ZapIcon}
          title="No recognition items yet"
          description="Sprints need recognition scenarios. Once some are added, you can start one here."
        />
      </>
    );
  }

  const aside = (
    <>
      <Card size="sm">
        <CardHeader>
          <CardTitle>
            <h2>Best sprint scores among friends</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FriendsBestList rows={friendsBest} />
        </CardContent>
      </Card>
      <Card size="sm">
        <CardHeader>
          <CardTitle>
            <h2>My sprints</h2>
          </CardTitle>
          <CardAction>
            <Button variant="link" size="sm" asChild className="h-auto px-0">
              <Link href="/sprints/stats">All stats</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          <SprintStatsSummary stats={stats} />
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Top confusions</h3>
            <ConfusionMap pairs={confusions} />
          </div>
        </CardContent>
      </Card>
    </>
  );

  return (
    <>
      {header}
      <SprintApp
        pickerPatterns={patternOptions.map(({ id, name, category }) => ({ id, name, category }))}
        setupPatterns={patternOptions
          .filter((p) => p.itemCount > 0)
          .map(({ id, name, category, itemCount }) => ({ id, name, category, itemCount }))}
        totalItems={totalItems}
        aside={aside}
      />
    </>
  );
}
