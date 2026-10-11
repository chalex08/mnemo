// OWNED BY: Social session — placeholder from Stage 0
import type { Metadata } from "next";
import { UsersIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Friends" };

export default function FriendsPage() {
  return (
    <>
      <PageHeader title="Friends" />
      <EmptyState
        icon={UsersIcon}
        title="Coming soon — built in a later stage"
        description="Your study group: add friends and see who is practising."
      />
    </>
  );
}
