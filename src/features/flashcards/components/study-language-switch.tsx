"use client";

import { useRouter } from "next/navigation";

import { LanguageSwitcher } from "@/components/shared";
import type { Language } from "@/types";
import { studyHref, type StudyParams } from "../schemas";

/** Per-session language switch for the study page; reloads the queue for the chosen language. */
export function StudyLanguageSwitch({ params, value }: { params: StudyParams; value: Language }) {
  const router = useRouter();
  return (
    <LanguageSwitcher
      variant="item"
      size="sm"
      value={value}
      onChange={(language) => router.push(studyHref({ ...params, language }))}
    />
  );
}
