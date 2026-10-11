"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { SendIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";

import { DifficultyBadge, LanguageSwitcher, UserAvatar } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";
import { sendChallenge, type ChallengeFormData } from "../../actions/challenges";
import type { ChallengeProblem } from "../../challenges";
import { ProblemSearch } from "./problem-search";

const MESSAGE_MAX = 280;

export type ChallengeFormProps = {
  data: ChallengeFormData;
  /** Show a problem search field (no fixed problem). */
  searchable?: boolean;
  onSent?: () => void;
};

/** Friend + language + message form shared by ChallengeButton and NewChallengeButton. */
export function ChallengeForm({ data, searchable = false, onSent }: ChallengeFormProps) {
  const { language: globalLanguage } = useLanguage();
  const [problem, setProblem] = useState<ChallengeProblem | null>(data.problem);
  const [friendId, setFriendId] = useState<string | null>(data.friends.length === 1 ? data.friends[0].userId : null);
  const [either, setEither] = useState(false);
  const [language, setLanguage] = useState<Language>(globalLanguage);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  if (data.friends.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-6 text-center">
        <UsersIcon className="size-6 text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">You need a friend to challenge.</p>
        <Button asChild size="sm" variant="outline">
          <Link href="/friends">Find friends</Link>
        </Button>
      </div>
    );
  }

  const friend = data.friends.find((f) => f.userId === friendId);
  const canSubmit = !!problem && !!friend && !pending;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!problem || !friend) return;
    startTransition(async () => {
      try {
        const res = await sendChallenge({
          toUserId: friend.userId,
          problemId: problem.id,
          language: either ? null : language,
          message: message.trim() || null,
        });
        toast.success(
          res.created
            ? `Challenge sent to ${friend.displayName}`
            : `${friend.displayName} already has an open challenge for this problem`,
        );
        onSent?.();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't send the challenge");
      }
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      {searchable ? (
        <ProblemSearch value={problem} onChange={setProblem} />
      ) : problem ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
          <span className="min-w-0 truncate font-medium">{problem.title}</span>
          <DifficultyBadge difficulty={problem.difficulty} />
        </div>
      ) : null}

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Friend</legend>
        <div role="radiogroup" aria-label="Friend" className="grid max-h-48 gap-1 overflow-y-auto">
          {data.friends.map((f) => {
            const selected = f.userId === friendId;
            return (
              <label
                key={f.userId}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors",
                  selected ? "border-primary bg-primary/5" : "hover:bg-muted/60",
                )}
              >
                <input
                  type="radio"
                  name="challenge-friend"
                  value={f.userId}
                  checked={selected}
                  onChange={() => setFriendId(f.userId)}
                  className="sr-only"
                  aria-label={f.displayName}
                />
                <UserAvatar displayName={f.displayName} avatarUrl={f.avatarUrl} size="sm" />
                <span className="min-w-0 flex-1 truncate">
                  {f.displayName} <span className="text-muted-foreground">@{f.username}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-2">
        <span className="text-sm font-medium" id="challenge-language-label">
          Language
        </span>
        <div role="group" className="flex flex-wrap items-center gap-2" aria-labelledby="challenge-language-label">
          <Button
            type="button"
            size="sm"
            variant={either ? "default" : "outline"}
            aria-pressed={either}
            onClick={() => setEither(true)}
          >
            Either
          </Button>
          <div className={cn(either && "opacity-50")}>
            <LanguageSwitcher
              variant="item"
              size="sm"
              value={language}
              onChange={(l) => {
                setLanguage(l);
                setEither(false);
              }}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {either ? "Any language counts." : "Only a solve in this language counts."}
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="challenge-message">Message (optional)</Label>
        <Textarea
          id="challenge-message"
          value={message}
          maxLength={MESSAGE_MAX}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Bet you can't do it in 15 minutes"
          rows={2}
        />
        <p className="text-right text-xs text-muted-foreground tabular-nums">
          {message.length}/{MESSAGE_MAX}
        </p>
      </div>

      <Button type="submit" disabled={!canSubmit}>
        <SendIcon /> {pending ? "Sending…" : "Send challenge"}
      </Button>
    </form>
  );
}
