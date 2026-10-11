import { cn } from "@/lib/utils";

export type ProgressBarProps = {
  value: number;
  max: number;
  /** Accessible label, e.g. "Today's reviews". */
  label?: string;
  className?: string;
};

/** Simple horizontal progress bar (no shadcn progress component in the foundation). */
export function ProgressBar({ value, max, label, className }: ProgressBarProps) {
  const safeMax = Math.max(0, max);
  const clamped = Math.min(Math.max(0, value), safeMax);
  const pct = safeMax === 0 ? 0 : Math.round((clamped / safeMax) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-300 ease-out",
          pct >= 100 ? "bg-success" : "bg-primary",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
