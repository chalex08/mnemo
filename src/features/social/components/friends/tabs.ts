/** Tab ids for /friends (`?tab=`). Shared by the server page and the client tabs. */
export const FRIENDS_TABS = ["friends", "requests", "sent", "find"] as const;
export type FriendsTab = (typeof FRIENDS_TABS)[number];

export function isFriendsTab(value: unknown): value is FriendsTab {
  return typeof value === "string" && (FRIENDS_TABS as readonly string[]).includes(value);
}
