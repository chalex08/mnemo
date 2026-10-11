import Link from "next/link";
import { cn } from "@/lib/utils";

/** Mnemo wordmark used on the signed-out pages. */
export function MnemoMark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
      >
        M
      </span>
      <span className="text-lg">Mnemo</span>
    </Link>
  );
}

/** Centered single-column layout for login, invite, onboarding pages. */
export function AuthShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main className="flex min-h-dvh flex-1 flex-col items-center justify-center px-4 py-10">
      <div className={cn("w-full max-w-md space-y-6", className)}>
        <div className="flex justify-center">
          <MnemoMark />
        </div>
        {children}
      </div>
    </main>
  );
}
