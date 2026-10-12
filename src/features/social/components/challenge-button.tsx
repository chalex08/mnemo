"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon, SwordsIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getChallengeFormData, type ChallengeFormData } from "../actions/challenges";
import { ChallengeForm } from "./challenges/challenge-form";

type ButtonSize = React.ComponentProps<typeof Button>["size"];

export type ChallengeButtonProps = {
  problemId: string;
  className?: string;
  size?: ButtonSize;
};

export type NewChallengeButtonProps = {
  className?: string;
  size?: ButtonSize;
};

/**
 * "Challenge a friend" button for a problem page. Opens a dialog (friend, language, message);
 * friends are loaded lazily when it opens. Must render inside the (app) shell (uses useLanguage).
 *
 * @example <ChallengeButton problemId={problem.id} size="sm" />
 */
export function ChallengeButton({ problemId, className, size = "sm" }: ChallengeButtonProps) {
  return (
    <ChallengeDialog
      problemId={problemId}
      title="Challenge a friend"
      description="They'll get it in their challenges. Once they accept, their next solve counts."
      trigger={
        <Button size={size} variant="outline" className={className}>
          <SwordsIcon /> Challenge a friend
        </Button>
      }
    />
  );
}

/** "New challenge" button for /challenges: same dialog with a problem search first. */
export function NewChallengeButton({ className, size = "default" }: NewChallengeButtonProps) {
  return (
    <ChallengeDialog
      problemId={null}
      title="New challenge"
      description="Pick a problem and a friend to challenge."
      trigger={
        <Button size={size} className={className}>
          <PlusIcon /> New challenge
        </Button>
      }
    />
  );
}

function ChallengeDialog({
  problemId,
  title,
  description,
  trigger,
}: {
  problemId: string | null;
  title: string;
  description: string;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ChallengeFormData | null>(null);
  // Bumped on every open so the form starts fresh.
  const [formKey, setFormKey] = useState(0);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setFormKey((k) => k + 1);
    getChallengeFormData(problemId)
      .then(setData)
      .catch(() => {
        toast.error("Couldn't load your friends");
        setOpen(false);
      });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {data ? (
          <ChallengeForm
            key={formKey}
            data={data}
            searchable={problemId === null}
            onSent={() => {
              setOpen(false);
              router.refresh();
            }}
          />
        ) : (
          <div className="grid gap-3" aria-busy>
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
