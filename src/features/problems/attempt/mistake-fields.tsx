"use client";

import { useId } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MISTAKE_CATEGORIES, mistakeCategoryLabel } from "@/features/mistakes/categories";
import type { Language } from "@/lib/language";
import type { MistakeCategory } from "@/types";

export type MistakeDraft = {
  enabled: boolean;
  category: MistakeCategory;
  /** "" = no pattern. */
  patternId: string;
  note: string;
};

export const EMPTY_MISTAKE: MistakeDraft = { enabled: false, category: "logic_error", patternId: "", note: "" };

const NO_PATTERN = "__none__";

/** Optional inline "Log a mistake" for the attempt being saved. */
export function MistakeFields({
  value,
  onChange,
  language,
  patterns,
}: {
  value: MistakeDraft;
  onChange: (next: MistakeDraft) => void;
  language: Language;
  patterns: { id: string; name: string }[];
}) {
  const id = useId();
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <Switch
          id={`${id}-toggle`}
          checked={value.enabled}
          onCheckedChange={(enabled) => onChange({ ...value, enabled })}
        />
        <Label htmlFor={`${id}-toggle`}>Log a mistake</Label>
      </div>
      {value.enabled ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-category`}>Category</Label>
            <Select
              value={value.category}
              onValueChange={(category) => onChange({ ...value, category: category as MistakeCategory })}
            >
              <SelectTrigger id={`${id}-category`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MISTAKE_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {mistakeCategoryLabel(c, language)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {patterns.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-pattern`}>Pattern (optional)</Label>
              <Select
                value={value.patternId || NO_PATTERN}
                onValueChange={(p) => onChange({ ...value, patternId: p === NO_PATTERN ? "" : p })}
              >
                <SelectTrigger id={`${id}-pattern`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_PATTERN}>No pattern</SelectItem>
                  {patterns.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={`${id}-note`}>What went wrong?</Label>
            <Textarea
              id={`${id}-note`}
              value={value.note}
              maxLength={2000}
              rows={2}
              onChange={(e) => onChange({ ...value, note: e.target.value })}
              placeholder="e.g. forgot to handle an empty input"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
