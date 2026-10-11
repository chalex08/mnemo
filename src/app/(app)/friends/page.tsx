// OWNED BY: Social session
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { InboxIcon, SearchIcon, SendIcon, UsersIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCurrentUser } from "@/lib/auth";
import { getFriendStatusMap, listFriendships, listMembers } from "@/features/social/friends";
import { FriendButton } from "@/features/social/components/friend-button";
import { FriendsTabs } from "@/features/social/components/friends/friends-tabs";
import { isFriendsTab } from "@/features/social/components/friends/tabs";
import { FormattedDate, MemberList, MemberRow } from "@/features/social/components/friends/member-row";

export const metadata: Metadata = { title: "Friends" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function FriendsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const tabParam = first(params.tab);
  const q = (first(params.q) ?? "").trim().slice(0, 100);

  const [{ friends, incoming, outgoing }, members, statusMap] = await Promise.all([
    listFriendships(user.id),
    listMembers(user.id, q || undefined, 100),
    getFriendStatusMap(user.id),
  ]);

  const defaultTab = isFriendsTab(tabParam) ? tabParam : "friends";

  // Rows are keyed by status so FriendButton (which keeps its own state) remounts with the fresh
  // server status after the revalidation that follows every friend action.
  const friendsPanel =
    friends.length === 0 ? (
      <EmptyState
        icon={UsersIcon}
        title="No friends yet"
        description="Friends can see each other's progress and activity. Find someone in your group to add."
        action={
          <Button asChild size="sm" variant="outline">
            <Link href="/friends?tab=find">Find members</Link>
          </Button>
        }
      />
    ) : (
      <MemberList>
        {friends.map((f) => (
          <MemberRow
            key={`${f.friendshipId}-friends`}
            member={f}
            detail={
              <>
                friends since <FormattedDate date={f.since} />
              </>
            }
            actions={
              <FriendButton
                userId={f.userId}
                displayName={f.displayName}
                status={{ kind: "friends", friendshipId: f.friendshipId }}
              />
            }
          />
        ))}
      </MemberList>
    );

  const requestsPanel =
    incoming.length === 0 ? (
      <EmptyState icon={InboxIcon} title="No pending requests" description="Friend requests you receive show up here." />
    ) : (
      <MemberList>
        {incoming.map((r) => (
          <MemberRow
            key={`${r.friendshipId}-incoming`}
            member={r}
            detail={
              <>
                asked <FormattedDate date={r.since} />
              </>
            }
            actions={
              <FriendButton
                userId={r.userId}
                displayName={r.displayName}
                status={{ kind: "incoming", friendshipId: r.friendshipId }}
              />
            }
          />
        ))}
      </MemberList>
    );

  const sentPanel =
    outgoing.length === 0 ? (
      <EmptyState icon={SendIcon} title="No sent requests" description="Requests you send stay here until they're answered." />
    ) : (
      <MemberList>
        {outgoing.map((r) => (
          <MemberRow
            key={`${r.friendshipId}-outgoing`}
            member={r}
            detail={
              <>
                sent <FormattedDate date={r.since} />
              </>
            }
            actions={
              <FriendButton
                userId={r.userId}
                displayName={r.displayName}
                status={{ kind: "outgoing", friendshipId: r.friendshipId }}
              />
            }
          />
        ))}
      </MemberList>
    );

  const findPanel = (
    <div className="flex flex-col gap-4">
      <Form action="/friends" role="search" className="flex gap-2">
        <input type="hidden" name="tab" value="find" />
        <Input
          key={q}
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search by name or username"
          aria-label="Search members"
          maxLength={100}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary" className="shrink-0">
          <SearchIcon /> Search
        </Button>
      </Form>
      {members.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title={q ? `No members match “${q}”` : "No other members yet"}
          description={q ? "Try a different name or username." : "Once others join, you can add them here."}
          action={
            q ? (
              <Button asChild size="sm" variant="outline">
                <Link href="/friends?tab=find">Clear search</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <MemberList>
          {members.map((m) => {
            const status = statusMap.get(m.userId) ?? { kind: "none" as const };
            return (
              <MemberRow
                key={`${m.userId}-${status.kind}`}
                member={m}
                actions={<FriendButton userId={m.userId} displayName={m.displayName} status={status} />}
              />
            );
          })}
        </MemberList>
      )}
    </div>
  );

  return (
    <>
      <PageHeader title="Friends" description="Your study group: add friends and see who is practising." />
      <FriendsTabs
        defaultTab={defaultTab}
        counts={{ friends: friends.length, requests: incoming.length, sent: outgoing.length }}
        panels={{ friends: friendsPanel, requests: requestsPanel, sent: sentPanel, find: findPanel }}
      />
    </>
  );
}
