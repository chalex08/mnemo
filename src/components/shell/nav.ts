import type { LucideIcon } from "lucide-react";
import {
  BugIcon,
  CalendarCheckIcon,
  DumbbellIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MicIcon,
  PuzzleIcon,
  RssIcon,
  ShapesIcon,
  SwordsIcon,
  TrophyIcon,
  UsersIcon,
  ZapIcon,
} from "lucide-react";

/**
 * Single source of truth for app navigation. The desktop sidebar, the mobile
 * bottom bar and the mobile "More" sheet are all rendered from this file.
 * To add a page: add an item here and create `src/app/(app)/<route>/page.tsx`.
 */
export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar (keep to 4; everything else lives under "More"). */
  mobilePrimary?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Practice",
    items: [
      { href: "/today", label: "Today", icon: CalendarCheckIcon, mobilePrimary: true },
      { href: "/patterns", label: "Patterns", icon: ShapesIcon, mobilePrimary: true },
      { href: "/drills", label: "Drills", icon: DumbbellIcon, mobilePrimary: true },
      { href: "/problems", label: "Problems", icon: PuzzleIcon },
      { href: "/sprints", label: "Sprints", icon: ZapIcon },
      { href: "/flashcards", label: "Flashcards", icon: LayersIcon },
      { href: "/mock", label: "Mock interview", icon: MicIcon },
      { href: "/mistakes", label: "Mistakes", icon: BugIcon },
    ],
  },
  {
    label: "Progress",
    items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon }],
  },
  {
    label: "Social",
    items: [
      { href: "/feed", label: "Feed", icon: RssIcon, mobilePrimary: true },
      { href: "/friends", label: "Friends", icon: UsersIcon },
      { href: "/leaderboard", label: "Leaderboard", icon: TrophyIcon },
      { href: "/challenges", label: "Challenges", icon: SwordsIcon },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

/** Items for the mobile bottom bar. */
export const MOBILE_PRIMARY_NAV: NavItem[] = ALL_NAV_ITEMS.filter((item) => item.mobilePrimary);

/** Groups for the mobile "More" sheet (everything not in the bottom bar). */
export const MOBILE_MORE_GROUPS: NavGroup[] = NAV_GROUPS.map((group) => ({
  ...group,
  items: group.items.filter((item) => !item.mobilePrimary),
})).filter((group) => group.items.length > 0);

/** True when `pathname` is `href` or a sub-route of it (e.g. /patterns/two-pointers). */
export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
