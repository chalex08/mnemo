import Link from "next/link";

import { cn } from "@/lib/utils";

import { UserAvatar, type UserAvatarSize } from "./user-avatar";

export type UserLinkProps = {
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  /** Avatar size. Default "sm". */
  size?: UserAvatarSize;
  /** Also show "@username" after the name. Default false. */
  showUsername?: boolean;
  className?: string;
};

/** Avatar + display name linking to the user's profile at `/u/[username]`. Server-safe. */
export function UserLink({
  username,
  displayName,
  avatarUrl,
  size = "sm",
  showUsername = false,
  className,
}: UserLinkProps) {
  return (
    <Link
      href={`/u/${encodeURIComponent(username)}`}
      className={cn(
        "inline-flex min-w-0 items-center gap-2 rounded-md font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      <UserAvatar displayName={displayName} avatarUrl={avatarUrl} size={size} />
      <span className="truncate">{displayName}</span>
      {showUsername ? (
        <span className="truncate font-normal text-muted-foreground">@{username}</span>
      ) : null}
    </Link>
  );
}
