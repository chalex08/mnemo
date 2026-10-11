import { Skeleton } from "@/components/ui/skeleton";

import { MobileBottomNav, MobileTopBar } from "./mobile-nav";
import { Sidebar } from "./sidebar";
import type { ShellUser } from "./types";

/** Shared content container: consistent width and padding for every app page. */
const MAIN_CLASSES =
  "mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-10 lg:px-8";

/**
 * Authenticated app chrome. Desktop: fixed left sidebar. Mobile: sticky top bar
 * + bottom tab bar with a "More" sheet. Navigation comes from `./nav.ts`.
 */
export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Sidebar user={user} />
      <div className="flex min-h-dvh flex-1 flex-col md:pl-60">
        <MobileTopBar user={user} />
        <main id="main" className={MAIN_CLASSES}>
          {children}
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}

/** Static placeholder for the shell while the session is resolved (Suspense fallback). */
export function AppShellSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col" aria-busy="true">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col gap-3 border-r border-sidebar-border bg-sidebar p-4 md:flex">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-8 w-full" />
        <div className="mt-2 space-y-2">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      </aside>
      <div className="flex flex-1 flex-col md:pl-60">
        <div className="flex h-14 items-center gap-2 border-b px-3 md:hidden">
          <Skeleton className="mr-auto h-7 w-24" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="size-8 rounded-full" />
        </div>
        <div className={MAIN_CLASSES}>
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}

/** Generic page-body skeleton (title, description, a few cards). */
export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-32 rounded-xl sm:col-span-2" />
      </div>
    </div>
  );
}
