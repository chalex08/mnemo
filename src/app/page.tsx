import Link from "next/link";
import {
  BrainIcon,
  CodeXmlIcon,
  DumbbellIcon,
  LockIcon,
  RepeatIcon,
  ShapesIcon,
  UsersIcon,
} from "lucide-react";

import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";

const FEATURES = [
  {
    icon: ShapesIcon,
    title: "Learn the patterns",
    description:
      "Sliding window, two pointers, monotonic stack, DP… Memorise each pattern's triggers and template so you recognise it on sight.",
  },
  {
    icon: RepeatIcon,
    title: "Spaced repetition",
    description:
      "An FSRS scheduler brings back templates, problems and flashcards right before you'd forget them.",
  },
  {
    icon: DumbbellIcon,
    title: "Deliberate practice",
    description:
      "Write templates from memory, run timed recognition sprints and mock interviews, and keep a mistake journal.",
  },
  {
    icon: CodeXmlIcon,
    title: "C++, Python 3 & Python 2",
    description: "Every template and solution in all three languages. Switch with one click.",
  },
  {
    icon: UsersIcon,
    title: "Better with friends",
    description: "A small private group: shared feed, friendly leaderboard and head-to-head challenges.",
  },
  {
    icon: BrainIcon,
    title: "Focused by design",
    description: "One daily queue tells you exactly what to do today. No noise, no ads.",
  },
] as const;

/** Public landing page. Static; signed-in members are redirected to /today by the proxy. */
export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo href="/" />
        <Button asChild variant="outline">
          <Link href="/login">Sign in</Link>
        </Button>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 sm:px-6">
        <section className="flex flex-col items-center py-16 text-center sm:py-24">
          <span className="mb-6 inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1 text-xs text-muted-foreground">
            <LockIcon className="size-3" aria-hidden />
            Invite-only · a small study group
          </span>
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Remember the patterns.{" "}
            <span className="text-primary">Ace the interview.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base text-muted-foreground text-pretty sm:text-lg">
            Mnemo helps you memorise LeetCode patterns with spaced repetition and deliberate
            practice, in C++, Python 3 or Python 2, alongside your friends.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="px-5">
              <Link href="/login">Sign in</Link>
            </Button>
            <p className="text-sm text-muted-foreground">
              No account? Ask a member for an invite link.
            </p>
          </div>
        </section>

        <section aria-label="Features" className="grid gap-4 pb-16 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <div key={title} className="rounded-xl border bg-card p-5">
              <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Icon className="size-4.5" aria-hidden />
              </div>
              <h2 className="font-medium">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground text-pretty">{description}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Mnemo · built for a few friends who like algorithms
      </footer>
    </div>
  );
}
