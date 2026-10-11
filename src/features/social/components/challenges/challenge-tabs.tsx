"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CHALLENGE_TABS, isChallengeTab, type ChallengeTab } from "./constants";

const LABELS: Record<ChallengeTab, string> = { incoming: "Incoming", sent: "Sent", completed: "Completed" };

/** Tabs whose selection is mirrored into `?tab=` (without a navigation). Panels are server-rendered. */
export function ChallengeTabs({
  initialTab,
  counts,
  panels,
}: {
  initialTab: ChallengeTab;
  counts: Partial<Record<ChallengeTab, number>>;
  panels: Record<ChallengeTab, React.ReactNode>;
}) {
  const [tab, setTab] = useState<ChallengeTab>(initialTab);

  const onValueChange = (value: string) => {
    if (!isChallengeTab(value)) return;
    const next = value;
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <Tabs value={tab} onValueChange={onValueChange}>
      <TabsList className="w-full sm:w-fit">
        {CHALLENGE_TABS.map((t) => (
          <TabsTrigger key={t} value={t} className="sm:px-3">
            {LABELS[t]}
            {counts[t] ? <span className="text-xs text-muted-foreground tabular-nums">{counts[t]}</span> : null}
          </TabsTrigger>
        ))}
      </TabsList>
      {CHALLENGE_TABS.map((t) => (
        <TabsContent key={t} value={t} className="mt-2">
          {panels[t]}
        </TabsContent>
      ))}
    </Tabs>
  );
}
