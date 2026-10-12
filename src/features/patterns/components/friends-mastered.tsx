import Link from "next/link";

import { UserAvatar } from "@/components/shared";
import { LANGUAGES } from "@/lib/language";
import type { FriendMastery } from "../queries";

/** Small avatar row: friends who have mastered this pattern (@/lib/mastery). Server-safe. */
export function FriendsMastered({ friends }: { friends: FriendMastery[] }) {
  if (friends.length === 0) return null;
  const shown = friends.slice(0, 8);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="friends-mastered">
      <span className="text-sm text-muted-foreground">Friends who&apos;ve mastered this</span>
      <ul className="flex -space-x-1.5">
        {shown.map((f) => {
          const label = `${f.displayName} (${f.languages.map((l) => LANGUAGES[l].displayName).join(", ")})`;
          return (
            <li key={f.userId}>
              <Link
                href={`/u/${f.username}`}
                title={label}
                aria-label={label}
                className="block rounded-full ring-2 ring-background"
              >
                <UserAvatar displayName={f.displayName} avatarUrl={f.avatarUrl} size="sm" />
              </Link>
            </li>
          );
        })}
      </ul>
      {friends.length > shown.length ? (
        <span className="text-xs text-muted-foreground">+{friends.length - shown.length}</span>
      ) : null}
    </div>
  );
}
