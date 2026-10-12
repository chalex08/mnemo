import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { UserLink } from "@/components/shared/user-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/features/auth/format";
import { getCurrentUserOrNull, requireAdmin } from "@/lib/auth";
import type { InviteStatus } from "@/lib/auth/invite-rules";
import { listInvites } from "@/lib/auth/invites";
import { getSiteUrl } from "@/lib/auth/site-url";
import { CopyButton, CreateInviteForm, RevokeInviteButton } from "../admin-client";

// Non-admins get the not-found page, so don't reveal the admin title in their tab either.
export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUserOrNull();
  return { title: user?.isAdmin ? "Invites" : "Not found" };
}

const STATUS_BADGE: Record<InviteStatus, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
  active: { label: "Active", variant: "default" },
  used: { label: "Used", variant: "secondary" },
  revoked: { label: "Revoked", variant: "destructive" },
  expired: { label: "Expired", variant: "outline" },
};

export default async function AdminInvitesPage() {
  await requireAdmin();
  const [invites, site] = await Promise.all([listInvites(), getSiteUrl()]);

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Invites"
        description="Each invite link can be used once."
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">
              <ArrowLeft /> Admin
            </Link>
          </Button>
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>New invite</CardTitle>
          <CardDescription>
            Share the link privately. Optionally lock it to the email address they&apos;ll sign in with.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateInviteForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>All invites</CardTitle>
        </CardHeader>
        <CardContent>
          {invites.length === 0 ? (
            <EmptyState title="No invites yet" description="Create one above to bring a friend in." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Status</TableHead>
                    <TableHead>Note / email</TableHead>
                    <TableHead className="hidden md:table-cell">Created</TableHead>
                    <TableHead>Used by</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invites.map((invite) => {
                    const badge = STATUS_BADGE[invite.status];
                    return (
                      <TableRow key={invite.id}>
                        <TableCell>
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                          {invite.status === "active" ? (
                            <div className="mt-1 text-xs whitespace-nowrap text-muted-foreground">
                              until {formatDate(invite.expiresAt)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-56">
                          <div className="truncate">{invite.note ?? <span className="text-muted-foreground">—</span>}</div>
                          {invite.email ? (
                            <div className="truncate text-xs text-muted-foreground">🔒 {invite.email}</div>
                          ) : null}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="whitespace-nowrap">{formatDate(invite.createdAt)}</div>
                          {invite.creator ? (
                            <div className="text-xs text-muted-foreground">
                              by{" "}
                              <UserLink
                                username={invite.creator.username}
                                displayName={invite.creator.displayName}
                                avatarUrl={invite.creator.avatarUrl}
                              />
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          {invite.usedByProfile ? (
                            <div>
                              <UserLink
                                username={invite.usedByProfile.username}
                                displayName={invite.usedByProfile.displayName}
                                avatarUrl={invite.usedByProfile.avatarUrl}
                              />
                              {invite.usedAt ? (
                                <div className="text-xs whitespace-nowrap text-muted-foreground">
                                  {formatDate(invite.usedAt)}
                                </div>
                              ) : null}
                            </div>
                          ) : invite.usedAt ? (
                            <span className="text-muted-foreground">Removed member</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {invite.status === "active" ? (
                            <div className="flex justify-end gap-2">
                              <CopyButton value={`${site}/invite/${invite.token}`} />
                              <RevokeInviteButton inviteId={invite.id} />
                            </div>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
