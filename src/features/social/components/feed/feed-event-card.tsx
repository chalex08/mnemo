import Link from "next/link";

import { LanguageBadge, UserAvatar } from "@/components/shared";
import { cn } from "@/lib/utils";
import { describeEvent, formatRelativeTime, type DescriptionPart } from "../../feed/copy";
import type { FeedEntry } from "../../feed/types";
import { ReactionBar } from "./reaction-bar";

export type FeedEventCardProps = {
  item: FeedEntry;
  viewerId?: string;
  className?: string;
};

function profileHref(username: string) {
  return `/u/${encodeURIComponent(username)}`;
}

function Part({ part }: { part: DescriptionPart }) {
  switch (part.kind) {
    case "text":
      return <>{part.text}</>;
    case "link":
      return (
        <Link href={part.href} className="font-medium text-foreground underline-offset-4 hover:underline">
          {part.text}
        </Link>
      );
    case "user":
      return part.username ? (
        <Link href={profileHref(part.username)} className="font-medium text-foreground hover:underline">
          {part.displayName}
        </Link>
      ) : (
        <span className="font-medium text-foreground">{part.displayName}</span>
      );
    case "language":
      return <LanguageBadge language={part.language} className="mx-0.5 align-middle" />;
  }
}

/** One feed event: avatar, friendly sentence with links, relative time and the reaction bar. */
export function FeedEventCard({ item, viewerId, className }: FeedEventCardProps) {
  const d = describeEvent(item);
  const created = new Date(item.createdAt);
  const valid = !Number.isNaN(created.getTime());

  return (
    <article
      className={cn("rounded-xl border bg-card p-3 text-card-foreground sm:p-4", className)}
      data-event-id={item.id}
      data-event-type={item.type}
      aria-label={d.text}
    >
      <div className="flex gap-3">
        <Link
          href={profileHref(item.author.username)}
          className="shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          tabIndex={-1}
          aria-hidden
        >
          <UserAvatar displayName={item.author.displayName} avatarUrl={item.author.avatarUrl} size="lg" />
        </Link>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="space-y-0.5">
            <p className="text-sm leading-relaxed text-pretty break-words text-muted-foreground">
              <Link href={profileHref(item.author.username)} className="font-semibold text-foreground hover:underline">
                {d.actor.displayName}
              </Link>{" "}
              {d.parts.map((part, i) => (
                <Part key={i} part={part} />
              ))}
            </p>
            {valid ? (
              <time
                dateTime={item.createdAt}
                title={created.toLocaleString("en", { dateStyle: "full", timeStyle: "short" })}
                className="text-xs text-muted-foreground"
                suppressHydrationWarning
              >
                {formatRelativeTime(created)}
              </time>
            ) : null}
          </div>
          <ReactionBar
            eventId={item.id}
            reactions={item.reactions}
            viewerReactions={item.viewerReactions}
            reactors={item.reactors}
            viewerId={viewerId}
          />
        </div>
      </div>
    </article>
  );
}
