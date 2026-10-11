// OWNED BY: Today / review queue session — placeholder from Stage 0
import type { Metadata } from "next";
import { CalendarCheckIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  return (
    <>
      <PageHeader title="Today" />
      <EmptyState
        icon={CalendarCheckIcon}
        title="Coming soon — built in a later stage"
        description="Your daily plan: due reviews, the next new problem and a short drill — one focused queue."
      />
    </>
  );
}
