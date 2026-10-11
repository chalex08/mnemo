import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Difficulty } from "@/types";

const DIFFICULTY_STYLES: Record<Difficulty, { label: string; className: string }> = {
  easy: {
    label: "Easy",
    className: "border-success/30 bg-success/10 text-success",
  },
  medium: {
    label: "Medium",
    className: "border-warning/40 bg-warning/10 text-warning-foreground dark:text-warning",
  },
  hard: {
    label: "Hard",
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
};

export type DifficultyBadgeProps = {
  difficulty: Difficulty;
  className?: string;
};

/** Easy / Medium / Hard pill in green / amber / red. Server-safe. */
export function DifficultyBadge({ difficulty, className }: DifficultyBadgeProps) {
  const style = DIFFICULTY_STYLES[difficulty];
  return (
    <Badge variant="outline" className={cn(style.className, className)}>
      {style.label}
    </Badge>
  );
}
