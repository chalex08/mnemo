import type { Metadata } from "next";
import { MailCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthShell } from "@/features/auth/auth-shell";
import { getInviteCookie } from "@/lib/auth/invite-cookie";
import { safeNextPath } from "@/lib/auth/redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERROR_MESSAGES: Record<string, string> = {
  link_invalid: "That sign-in link is invalid or has expired. Request a new one.",
  missing_code: "That sign-in link is incomplete. Request a new one.",
  oauth_start_failed: "Couldn't start GitHub sign-in. Please try again.",
  access_denied: "Sign-in was cancelled.",
};

function errorMessage(code: string): string {
  return ERROR_MESSAGES[code] ?? `Sign-in failed: ${code.slice(0, 160)}`;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = one(sp.error);
  const next = safeNextPath(one(sp.next), "");
  const hasInvite = Boolean(await getInviteCookie()) || one(sp.invite) === "1";

  return (
    <AuthShell>
      <Card>
        <CardHeader className="text-center">
          <CardTitle role="heading" aria-level={1} className="text-xl">Welcome to Mnemo</CardTitle>
          <CardDescription>
            Learn LeetCode patterns with spaced repetition — together with friends.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasInvite ? (
            <Alert>
              <MailCheck />
              <AlertTitle>Invite accepted</AlertTitle>
              <AlertDescription>Sign in to join. Use the same browser you opened the invite in.</AlertDescription>
            </Alert>
          ) : null}
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Couldn&apos;t sign you in</AlertTitle>
              <AlertDescription>{errorMessage(error)}</AlertDescription>
            </Alert>
          ) : null}
          <LoginForm next={next} />
          <p className="text-center text-xs text-muted-foreground text-pretty">
            Mnemo is invite-only — you need an invite link unless you&apos;re an admin.
          </p>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
