// OWNED BY: Mock interview session — placeholder from Stage 0
import type { Metadata } from "next";
import { MicIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Mock interview" };

export default function MockPage() {
  return (
    <>
      <PageHeader title="Mock interview" />
      <EmptyState
        icon={MicIcon}
        title="Coming soon — built in a later stage"
        description="Timed, interview-style sessions with an unseen problem and a self-review at the end."
      />
    </>
  );
}
