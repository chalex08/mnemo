// OWNED BY: Sprints session
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";

import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfusionMap } from "@/features/sprints/components/confusion-map";
import {
  FriendsBestList,
  PatternAccuracyList,
  RecentSprintsList,
  SprintStatsSummary,
} from "@/features/sprints/components/stats-panels";
import { getConfusionPairs, getFriendsBestSprints, getSprintStats } from "@/features/sprints/stats";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sprint stats" };

export default async function SprintStatsPage() {
  const user = await getCurrentUser();
  // Sequential on purpose: the shared DB pool hangs with >5 concurrent queries.
  const stats = await getSprintStats(user.id);
  const confusions = await getConfusionPairs(user.id, { limit: 20 });
  const friendsBest = await getFriendsBestSprints(user.id);

  return (
    <>
      <PageHeader
        title="Sprint stats"
        description="Your recognition accuracy across every sprint."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/sprints">
              <ArrowLeftIcon data-icon="inline-start" />
              Sprints
            </Link>
          </Button>
        }
      />
      <div className="space-y-4">
        <SprintStatsSummary stats={stats} />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Confusion map</h2>
              </CardTitle>
              <CardDescription>Actual pattern → what you picked instead. Most common first.</CardDescription>
            </CardHeader>
            <CardContent>
              <ConfusionMap pairs={confusions} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Accuracy by pattern</h2>
              </CardTitle>
              <CardDescription>Weakest first.</CardDescription>
            </CardHeader>
            <CardContent>
              <PatternAccuracyList rows={stats.byPattern} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Recent sprints</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <RecentSprintsList recent={stats.recent} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Best among friends</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FriendsBestList rows={friendsBest} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
