import type { Metadata } from "next";
import Link from "next/link";
import { Ticket, Users } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { UserLink } from "@/components/shared/user-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatRelative } from "@/features/auth/format";
import { getCurrentUserOrNull, requireAdmin } from "@/lib/auth";
import { listInvites } from "@/lib/auth/invites";
import { listMembers } from "@/lib/auth/membership";
import { RemoveMemberButton } from "./admin-client";

// Non-admins get the not-found page, so don't reveal the admin title in their tab either.
export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUserOrNull();
  return { title: user?.isAdmin ? "Admin" : "Not found" };
}

export default async function AdminPage() {
  const admin = await requireAdmin();
  const [members, invites] = await Promise.all([listMembers(), listInvites()]);
  const activeInvites = invites.filter((i) => i.status === "active").length;
  const now = new Date();

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Admin"
        description="Manage who's in Mnemo."
        actions={
          <Button asChild>
            <Link href="/admin/invites">
              <Ticket /> Invites
            </Link>
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <Users className="size-4" /> Members
            </CardDescription>
            <CardTitle className="text-3xl tabular-nums">{members.length}</CardTitle>
          </CardHeader>
        </Card>
        <Link href="/admin/invites" className="rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <Card className="h-full transition-colors hover:bg-muted/40">
            <CardHeader>
              <CardDescription className="flex items-center gap-2">
                <Ticket className="size-4" /> Active invites
              </CardDescription>
              <CardTitle className="text-3xl tabular-nums">{activeInvites}</CardTitle>
            </CardHeader>
          </Card>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
          <CardDescription>
            Removing a member deletes their profile and all their data. Their sign-in account still exists,
            but they can&apos;t get back in without a new invite.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead className="hidden sm:table-cell">Invited by</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="hidden sm:table-cell">Last active</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <UserLink username={m.username} displayName={m.displayName} avatarUrl={m.avatarUrl} />
                        <span className="text-xs text-muted-foreground">@{m.username}</span>
                        {m.isAdmin ? <Badge variant="secondary">Admin</Badge> : null}
                        {!m.onboarded ? <Badge variant="outline">Onboarding</Badge> : null}
                        {m.userId === admin.id ? <Badge variant="outline">You</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {m.inviter ? (
                        <UserLink
                          username={m.inviter.username}
                          displayName={m.inviter.displayName}
                          avatarUrl={m.inviter.avatarUrl}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(m.createdAt)}</TableCell>
                    <TableCell className="hidden whitespace-nowrap sm:table-cell">
                      {formatRelative(m.lastActiveAt, now)}
                    </TableCell>
                    <TableCell className="text-right">
                      {!m.isAdmin && m.userId !== admin.id ? (
                        <RemoveMemberButton userId={m.userId} displayName={m.displayName} />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
