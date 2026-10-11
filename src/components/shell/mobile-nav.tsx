"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { EllipsisIcon } from "lucide-react";

import { LanguageSwitcher } from "@/components/shared/language-switcher";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import { Logo } from "./logo";
import { MOBILE_MORE_GROUPS, MOBILE_PRIMARY_NAV, isNavItemActive } from "./nav";
import { ThemeToggle } from "./theme-toggle";
import type { ShellUser } from "./types";
import { UserMenu } from "./user-menu";

/** Mobile (< md) sticky top bar: logo, global language, theme toggle, account menu. */
export function MobileTopBar({ user }: { user: ShellUser }) {
  return (
    <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-b bg-background/85 px-3 pt-[env(safe-area-inset-top)] backdrop-blur supports-backdrop-filter:bg-background/70 md:hidden">
      <Logo className="mr-auto" />
      <LanguageSwitcher size="sm" />
      <ThemeToggle />
      <UserMenu user={user} />
    </header>
  );
}

const tabClasses = (active: boolean) =>
  cn(
    "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[0.7rem] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
    active ? "text-primary" : "text-muted-foreground hover:text-foreground",
  );

/** Mobile (< md) fixed bottom tab bar with the primary items plus a "More" sheet. */
export function MobileBottomNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = MOBILE_MORE_GROUPS.some((group) =>
    group.items.some((item) => isNavItemActive(pathname, item.href)),
  );

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-backdrop-filter:bg-background/75 md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-md items-stretch gap-1 px-2">
        {MOBILE_PRIMARY_NAV.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={tabClasses(active)}
            >
              <Icon className="size-5" aria-hidden />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger className={tabClasses(moreActive || moreOpen)}>
            <EllipsisIcon className="size-5" aria-hidden />
            <span>More</span>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="pb-0">
              <SheetTitle>More</SheetTitle>
              <SheetDescription className="sr-only">All Mnemo sections</SheetDescription>
            </SheetHeader>
            <div className="space-y-5 px-4">
              {MOBILE_MORE_GROUPS.map((group) => (
                <section key={group.label}>
                  <h3 className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </h3>
                  <ul className="grid grid-cols-3 gap-2">
                    {group.items.map((item) => {
                      const active = isNavItemActive(pathname, item.href);
                      const Icon = item.icon;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setMoreOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "flex h-20 flex-col items-center justify-center gap-1.5 rounded-xl border p-2 text-center text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                              active
                                ? "border-primary/40 bg-primary/10 text-primary"
                                : "bg-card hover:bg-muted",
                            )}
                          >
                            <Icon className="size-5" aria-hidden />
                            <span className="leading-tight">{item.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}
