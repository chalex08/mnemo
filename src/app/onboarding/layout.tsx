import { AuthShell } from "@/features/auth/auth-shell";

/** Simple centered layout, outside the (app) shell. */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <AuthShell className="max-w-lg">{children}</AuthShell>;
}
