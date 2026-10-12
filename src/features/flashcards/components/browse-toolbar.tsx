"use client";

import Form from "next/form";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LANGUAGES } from "@/lib/language";
import { BROWSE_DECKS, browseHref, DECK_LABELS, type BrowseDeck, type BrowseLang, type BrowseParams } from "../schemas";

const LANG_LABELS: Record<BrowseLang, string> = {
  all: "All languages",
  cpp: LANGUAGES.cpp.displayName,
  python: LANGUAGES.python.displayName,
  python2: LANGUAGES.python2.displayName,
  neutral: "Language-neutral",
};

/** Search + filters for the card browser. Every change navigates (server-side filtering). */
export function BrowseToolbar({ params }: { params: BrowseParams }) {
  const router = useRouter();
  const [q, setQ] = useState(params.q);
  const [pending, startTransition] = useTransition();

  const go = (patch: Partial<BrowseParams>) =>
    startTransition(() => router.push(browseHref({ ...params, q, ...patch, page: 1 })));

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3 sm:p-4" aria-busy={pending || undefined}>
      {/* Native GET form: works before hydration; next/form does client-side navigation. */}
      <Form action="/flashcards/browse" role="search" className="flex gap-2">
        {params.deck !== "all" ? <input type="hidden" name="deck" value={params.deck} /> : null}
        {params.lang !== "all" ? <input type="hidden" name="lang" value={params.lang} /> : null}
        {params.mine ? <input type="hidden" name="mine" value="1" /> : null}
        <Label htmlFor="flashcard-search" className="sr-only">
          Search cards
        </Label>
        <Input
          id="flashcard-search"
          name="q"
          type="search"
          placeholder="Search front or back…"
          value={q}
          maxLength={200}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary">
          <SearchIcon aria-hidden />
          Search
        </Button>
      </Form>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={params.deck} onValueChange={(v) => go({ deck: v as BrowseDeck })}>
          <SelectTrigger size="sm" aria-label="Deck filter" className="min-w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BROWSE_DECKS.map((d) => (
              <SelectItem key={d} value={d}>
                {d === "all" ? "All decks" : DECK_LABELS[d]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={params.lang} onValueChange={(v) => go({ lang: v as BrowseLang })}>
          <SelectTrigger size="sm" aria-label="Language filter" className="min-w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(LANG_LABELS) as BrowseLang[]).map((l) => (
              <SelectItem key={l} value={l}>
                {LANG_LABELS[l]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2 px-1">
          <Switch id="mine-only" checked={params.mine} onCheckedChange={(mine) => go({ mine })} />
          <Label htmlFor="mine-only" className="text-sm">
            Mine only
          </Label>
        </div>
      </div>
    </div>
  );
}
