// OWNED BY: Dashboard / progress session — placeholder from Stage 0
import type { Metadata } from "next";
import { LayoutDashboardIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" />
      <EmptyState
        icon={LayoutDashboardIcon}
        title="Coming soon — built in a later stage"
        description="Streaks, retention, pattern mastery and time spent — your progress at a glance."
      />
    </>
  );
}
