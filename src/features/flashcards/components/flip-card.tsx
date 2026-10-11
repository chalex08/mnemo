"use client";

import { cn } from "@/lib/utils";

/**
 * Two-sided card with a CSS 3D flip. Both faces share one grid cell so the card takes the
 * height of the taller face. The flip animation is disabled under prefers-reduced-motion.
 */
export function FlipCard({
  flipped,
  onFlip,
  front,
  back,
  className,
}: {
  flipped: boolean;
  onFlip: () => void;
  front: React.ReactNode;
  back: React.ReactNode;
  className?: string;
}) {
  const face = "col-start-1 row-start-1 min-h-56 rounded-xl border bg-card p-5 shadow-sm backface-hidden sm:p-6";
  return (
    <div className={cn("perspective-[1400px]", className)}>
      <div
        data-testid="flashcard"
        data-flipped={flipped}
        onClick={onFlip}
        className={cn(
          "grid cursor-pointer transition-transform duration-500 ease-out transform-3d motion-reduce:transition-none",
          flipped && "rotate-y-180",
        )}
      >
        <section aria-label="Card front" aria-hidden={flipped} inert={flipped} className={face}>
          {front}
        </section>
        <section aria-label="Card back" aria-hidden={!flipped} inert={!flipped} className={cn(face, "rotate-y-180")}>
          {back}
        </section>
      </div>
    </div>
  );
}
