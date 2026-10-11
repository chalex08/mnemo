"use client";

import { useSearchParams } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isFriendsTab, type FriendsTab } from "./tabs";

export type FriendsTabsProps = {
  /** Tab to show when the URL has no valid ?tab=. */
  defaultTab: FriendsTab;
  counts: { friends: number; requests: number; sent: number };
  panels: Record<FriendsTab, React.ReactNode>;
};

/**
 * URL-driven tabs for /friends. The active tab lives in `?tab=` (updated with replaceState, which
 * Next syncs into its router) so it survives the refresh after a server action and can be linked.
 */
export function FriendsTabs({ defaultTab, counts, panels }: FriendsTabsProps) {
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("tab");
  const active = isFriendsTab(fromUrl) ? fromUrl : defaultTab;

  function select(value: string) {
    if (!isFriendsTab(value)) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

  return (
    <Tabs value={active} onValueChange={select} className="gap-4">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="friends" className="px-2 sm:px-3">
          Friends
          <Count value={counts.friends} />
        </TabsTrigger>
        <TabsTrigger value="requests" className="px-2 sm:px-3">
          Requests
          <Count value={counts.requests} highlight />
        </TabsTrigger>
        <TabsTrigger value="sent" className="px-2 sm:px-3">
          Sent
          <Count value={counts.sent} />
        </TabsTrigger>
        <TabsTrigger value="find" className="px-2 sm:px-3">
          <span className="sm:hidden">Find</span>
          <span className="hidden sm:inline">Find members</span>
        </TabsTrigger>
      </TabsList>
      {(Object.keys(panels) as FriendsTab[]).map((tab) => (
        <TabsContent key={tab} value={tab}>
          {panels[tab]}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function Count({ value, highlight = false }: { value: number; highlight?: boolean }) {
  if (value === 0 && highlight) return null;
  return (
    <Badge
      variant={highlight ? "default" : "secondary"}
      className="h-4 min-w-4 px-1 text-[10px] tabular-nums"
    >
      {value}
    </Badge>
  );
}
