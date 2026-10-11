import { UserLink } from "@/components/shared";
import type { MemberSummary } from "../../friends";

export type MemberRowProps = {
  member: MemberSummary;
  /** Secondary line under the name, e.g. "Friends since Oct 3, 2026". */
  detail?: React.ReactNode;
  /** Controls on the right (they wrap under the name on narrow screens). */
  actions?: React.ReactNode;
};

/** One person in a /friends list. Server-safe. */
export function MemberRow({ member, detail, actions }: MemberRowProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <UserLink
          username={member.username}
          displayName={member.displayName}
          avatarUrl={member.avatarUrl}
          size="md"
          className="max-w-full"
        />
        <p className="truncate pl-10 text-xs text-muted-foreground">
          @{member.username}
          {detail ? <> · {detail}</> : null}
        </p>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </li>
  );
}

export function MemberList({ children }: { children: React.ReactNode }) {
  return <ul className="flex flex-col gap-2">{children}</ul>;
}

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function FormattedDate({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>;
}
