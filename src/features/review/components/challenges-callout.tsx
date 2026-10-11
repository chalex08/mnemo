import Link from "next/link";
import { SwordsIcon } from "lucide-react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** "N pending challenge(s) from friends" with a link to /challenges. Renders nothing for 0. Server-safe. */
export function ChallengesCallout({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Alert role="status">
      <SwordsIcon aria-hidden />
      <AlertTitle>
        {count} pending challenge{count === 1 ? "" : "s"} from friends
      </AlertTitle>
      <AlertDescription>Accept or decline them on the challenges page.</AlertDescription>
      <AlertAction>
        <Button asChild size="sm" variant="outline">
          <Link href="/challenges">View</Link>
        </Button>
      </AlertAction>
    </Alert>
  );
}
