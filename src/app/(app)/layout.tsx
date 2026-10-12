import { AppShell } from "@/components/shell/app-shell";
import { TimeZoneSync } from "@/components/shell/time-zone-sync";
import type { ShellUser } from "@/components/shell/types";
import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";
import { LanguageProvider } from "@/lib/use-language";

/**
 * Authenticated area. Every route under `src/app/(app)/` requires a signed-in,
 * onboarded member (getCurrentUser redirects otherwise) and gets the app shell
 * plus the global language context.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const settings = await getUserSettings(user.id);

  const shellUser: ShellUser = {
    username: user.profile.username,
    displayName: user.profile.displayName,
    avatarUrl: user.profile.avatarUrl,
    email: user.email,
    isAdmin: user.isAdmin,
  };

  return (
    <LanguageProvider initialLanguage={settings.preferredLanguage}>
      <TimeZoneSync serverTimeZone={settings.timeZone} />
      <AppShell user={shellUser}>{children}</AppShell>
    </LanguageProvider>
  );
}
