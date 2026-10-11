import type { Metadata } from "next";
import Link from "next/link";
import { CompassIcon } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-16">
      <Logo href="/" />
      <EmptyState
        icon={CompassIcon}
        title="This page doesn't exist"
        description="The link may be broken, or the page may have moved."
        action={
          <Button asChild>
            <Link href="/today">Go to Today</Link>
          </Button>
        }
        className="w-full max-w-md"
      />
    </main>
  );
}
