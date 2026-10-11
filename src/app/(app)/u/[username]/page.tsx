// OWNED BY: Social session — placeholder from Stage 0
import type { Metadata } from "next";
import { UserIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Profile" };

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return (
    <>
      <PageHeader title="Profile" description={`@${username}`} />
      <EmptyState
        icon={UserIcon}
        title="Coming soon — built in a later stage"
        description="A member's public profile: stats, streak and recent activity."
      />
    </>
  );
}
