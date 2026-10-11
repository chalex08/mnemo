/**
 * The narrow, serialisable slice of the current user that the client-side
 * shell needs. Built from `CurrentUser` in `src/app/(app)/layout.tsx`.
 */
export type ShellUser = {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  email: string | null;
  isAdmin: boolean;
};
