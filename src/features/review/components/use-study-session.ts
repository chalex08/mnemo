"use client";

import { useCallback, useEffect, useRef } from "react";

import { endStudySession, startStudySession } from "@/lib/sessions";
import type { StudySessionKind } from "@/types";

/**
 * Lazily started study session: call `ensureStarted()` on the first real interaction and
 * `end()` when the work is finished. Ends best-effort on unmount and on `pagehide`.
 */
export function useStudySession(kind: StudySessionKind) {
  const sessionRef = useRef<Promise<string | null> | null>(null);

  const ensureStarted = useCallback(() => {
    if (sessionRef.current) return;
    sessionRef.current = startStudySession(kind)
      .then((s) => s.id)
      .catch(() => null);
  }, [kind]);

  const end = useCallback(() => {
    const pending = sessionRef.current;
    sessionRef.current = null;
    if (!pending) return;
    void pending
      .then((id) => (id ? endStudySession(id) : undefined))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onPageHide = () => end();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      end();
    };
  }, [end]);

  return { ensureStarted, end };
}
