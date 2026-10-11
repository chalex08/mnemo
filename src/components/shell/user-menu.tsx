"use client";

import Link from "next/link";
import { useRef } from "react";
import { LogOutIcon, SettingsIcon, ShieldIcon, UserIcon } from "lucide-react";

import { UserAvatar } from "@/components/shared/user-avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/lib/auth/actions";
import { cn } from "@/lib/utils";

import type { ShellUser } from "./types";

/**
 * Avatar button opening the account menu: Profile, Settings, Admin (admins
 * only) and Sign out. With `showName` the trigger also shows the display name
 * (used in the desktop sidebar footer).
 */
export function UserMenu({
  user,
  showName = false,
  className,
}: {
  user: ShellUser;
  showName?: boolean;
  className?: string;
}) {
  // The form lives outside the menu content so it stays mounted when the menu closes.
  const signOutForm = useRef<HTMLFormElement>(null);

  return (
    <>
      <form ref={signOutForm} action={signOutAction} className="hidden" />
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex min-w-0 items-center gap-2 rounded-lg p-1 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-muted",
            className,
          )}
          aria-label="Account menu"
        >
          <UserAvatar displayName={user.displayName} avatarUrl={user.avatarUrl} size="md" />
          {showName ? (
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{user.displayName}</span>
              <span className="block truncate text-xs text-muted-foreground">
                @{user.username}
              </span>
            </span>
          ) : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate font-medium text-foreground">
              {user.displayName}
            </span>
            {user.email ? (
              <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
            ) : null}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href={`/u/${encodeURIComponent(user.username)}`}>
                <UserIcon />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <SettingsIcon />
                Settings
              </Link>
            </DropdownMenuItem>
            {user.isAdmin ? (
              <DropdownMenuItem asChild>
                <Link href="/admin">
                  <ShieldIcon />
                  Admin
                </Link>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => signOutForm.current?.requestSubmit()}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
