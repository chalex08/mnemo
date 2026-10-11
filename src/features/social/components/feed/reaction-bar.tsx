"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ReactionEmoji } from "@/types";
import { toggleFeedReaction } from "../../actions/feed";
import { FEED_REACTIONS, type FeedUserRef } from "../../feed/types";

export type ReactionBarProps = {
  eventId: string;
  reactions: Record<ReactionEmoji, number>;
  viewerReactions: ReactionEmoji[];
  reactors: Partial<Record<ReactionEmoji, FeedUserRef[]>>;
  /** Current user's id, used to add/remove them from the who-reacted list optimistically. */
  viewerId?: string;
  className?: string;
};

type State = {
  counts: Record<ReactionEmoji, number>;
  mine: ReactionEmoji[];
  reactors: Partial<Record<ReactionEmoji, FeedUserRef[]>>;
};

type Slice = { count: number; mine: boolean; reactors: FeedUserRef[] };

function sliceOf(state: State, emoji: ReactionEmoji): Slice {
  return { count: state.counts[emoji] ?? 0, mine: state.mine.includes(emoji), reactors: state.reactors[emoji] ?? [] };
}

function withSlice(state: State, emoji: ReactionEmoji, slice: Slice): State {
  return {
    counts: { ...state.counts, [emoji]: slice.count },
    mine: slice.mine ? [...new Set([...state.mine, emoji])] : state.mine.filter((e) => e !== emoji),
    reactors: { ...state.reactors, [emoji]: slice.reactors },
  };
}

function names(list: FeedUserRef[]): string {
  return list.map((r) => r.displayName).join(", ");
}

/**
 * The fixed reaction set as toggleable chips with counts. Optimistic, with rollback + toast on error.
 * Who reacted: a tooltip per chip on hover/focus, and an inline names line on small screens.
 */
export function ReactionBar({ eventId, reactions, viewerReactions, reactors, viewerId, className }: ReactionBarProps) {
  const [state, setState] = useState<State>(() => ({
    counts: { ...reactions },
    mine: [...viewerReactions],
    reactors: { ...reactors },
  }));
  const [pending, setPending] = useState<ReactionEmoji[]>([]);

  async function toggle(emoji: ReactionEmoji) {
    if (pending.includes(emoji)) return;
    const before = sliceOf(state, emoji);
    const me: FeedUserRef = { userId: viewerId ?? "me", username: "", displayName: "You" };
    const optimistic: Slice = before.mine
      ? {
          count: Math.max(0, before.count - 1),
          mine: false,
          reactors: before.reactors.filter((r) => r.userId !== me.userId),
        }
      : { count: before.count + 1, mine: true, reactors: [...before.reactors, me] };
    setState((s) => withSlice(s, emoji, optimistic));
    setPending((p) => [...p, emoji]);
    try {
      const res = await toggleFeedReaction(eventId, emoji);
      setState((s) => withSlice(s, emoji, { count: res.count, mine: res.reacted, reactors: res.reactors }));
    } catch {
      setState((s) => withSlice(s, emoji, before));
      toast.error("Couldn't update your reaction. Please try again.");
    } finally {
      setPending((p) => p.filter((e) => e !== emoji));
    }
  }

  const summary = FEED_REACTIONS.filter((e) => (state.reactors[e]?.length ?? 0) > 0);

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reactions">
        {FEED_REACTIONS.map((emoji) => {
          const { count, mine, reactors: who } = sliceOf(state, emoji);
          const label =
            `${emoji} ${count} ${count === 1 ? "reaction" : "reactions"}` + (who.length ? ` — ${names(who)}` : "");
          const chip = (
            <button
              type="button"
              aria-pressed={mine}
              aria-label={label}
              data-emoji={emoji}
              onClick={() => void toggle(emoji)}
              className={cn(
                "inline-flex h-8 min-w-11 items-center justify-center gap-1 rounded-full border px-2.5 text-sm tabular-nums transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50",
                mine
                  ? "border-primary/50 bg-primary/15 text-foreground"
                  : count > 0
                    ? "border-border bg-muted/40 text-foreground hover:bg-muted"
                    : "border-transparent text-muted-foreground opacity-60 hover:bg-muted hover:opacity-100",
              )}
            >
              <span aria-hidden>{emoji}</span>
              {count > 0 ? (
                <span aria-hidden className="text-xs font-medium">
                  {count}
                </span>
              ) : null}
            </button>
          );
          if (who.length === 0) return <span key={emoji}>{chip}</span>;
          return (
            <Tooltip key={emoji}>
              <TooltipTrigger asChild>{chip}</TooltipTrigger>
              <TooltipContent className="hidden sm:inline-flex">{names(who)}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      {summary.length > 0 ? (
        <p className="text-xs text-muted-foreground sm:hidden" data-testid="reactors-inline">
          {summary.map((e, i) => (
            <span key={e}>
              {i > 0 ? " · " : null}
              <span aria-hidden>{e}</span> {names(state.reactors[e] ?? [])}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
