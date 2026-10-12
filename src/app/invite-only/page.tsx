import type { Metadata } from "next";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthShell } from "@/features/auth/auth-shell";
import { INVITE_REASON_MESSAGES, isInviteInvalidReason } from "@/lib/auth/invite-rules";

export const metadata: Metadata = { title: "Invite only" };

export default async function InviteOnlyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { reason } = await searchParams;
  const reasonText = isInviteInvalidReason(reason) ? INVITE_REASON_MESSAGES[reason] : null;

  return (
    <AuthShell>
      <Card className="text-center">
        <CardHeader>
          <div className="mx-auto mb-2 grid size-12 place-items-center rounded-full bg-muted">
            <Lock className="size-5 text-muted-foreground" />
          </div>
          <CardTitle role="heading" aria-level={1} className="text-xl">Mnemo is invite-only</CardTitle>
          <CardDescription className="text-pretty">
            Mnemo is a small study group for friends. To join, ask a member for an invite link, open it,
            and then sign in.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {reasonText ? (
            <p className="rounded-lg border bg-muted/40 p-3 text-sm text-pretty">{reasonText}</p>
          ) : null}
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
