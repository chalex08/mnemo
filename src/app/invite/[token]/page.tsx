import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AuthShell } from "@/features/auth/auth-shell";
import { getCurrentUserOrNull } from "@/lib/auth";
import { INVITE_REASON_MESSAGES, maskEmail } from "@/lib/auth/invite-rules";
import { validateInvite } from "@/lib/auth/invites";
import { getProfileSummary } from "@/lib/auth/membership";
import { acceptInviteAction } from "./actions";

export const metadata: Metadata = { title: "You're invited" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [result, member] = await Promise.all([validateInvite(token), getCurrentUserOrNull()]);

  if (member) {
    return (
      <AuthShell>
        <Card className="text-center">
          <CardHeader>
            <CardTitle role="heading" aria-level={1} className="text-xl">You&apos;re already a member</CardTitle>
            <CardDescription>This invite is for someone new — pass it on!</CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild className="w-full">
              <Link href="/today">Go to Today</Link>
            </Button>
          </CardFooter>
        </Card>
      </AuthShell>
    );
  }

  if (!result.ok) {
    return (
      <AuthShell>
        <Card className="text-center">
          <CardHeader>
            <div className="mx-auto mb-2 grid size-12 place-items-center rounded-full bg-muted">
              <CircleAlert className="size-5 text-muted-foreground" />
            </div>
            <CardTitle role="heading" aria-level={1} className="text-xl">This invite isn&apos;t valid</CardTitle>
            <CardDescription className="text-pretty">
              {INVITE_REASON_MESSAGES[result.reason]} Ask whoever invited you for a new one.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Go to sign in</Link>
            </Button>
          </CardFooter>
        </Card>
      </AuthShell>
    );
  }

  const { invite } = result;
  const inviter = await getProfileSummary(invite.createdBy);
  const expires = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(
    invite.expiresAt,
  );

  return (
    <AuthShell>
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 grid size-12 place-items-center rounded-full bg-primary/10">
            <PartyPopper className="size-5 text-primary" />
          </div>
          <CardTitle role="heading" aria-level={1} className="text-xl">You&apos;re invited to Mnemo</CardTitle>
          <CardDescription className="text-pretty">
            {inviter ? (
              <>
                <span className="font-medium text-foreground">{inviter.displayName}</span> invited you
                to practise LeetCode patterns together.
              </>
            ) : (
              "You've been invited to practise LeetCode patterns together."
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {invite.note ? (
            <blockquote className="rounded-lg border-l-2 border-primary bg-muted/40 px-3 py-2 italic">
              {invite.note}
            </blockquote>
          ) : null}
          {invite.email ? (
            <p className="text-muted-foreground">
              This invite is for <span className="font-medium text-foreground">{maskEmail(invite.email)}</span> —
              sign in with that email.
            </p>
          ) : null}
          <p className="text-muted-foreground">Valid until {expires}.</p>
        </CardContent>
        <CardFooter>
          <form action={acceptInviteAction.bind(null, token)} className="w-full">
            <Button type="submit" size="lg" className="w-full">
              Continue to sign in
            </Button>
          </form>
        </CardFooter>
      </Card>
    </AuthShell>
  );
}
