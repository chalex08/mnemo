"use client";

import { endStudySession, startStudySession } from "@/lib/sessions";

/**
 * One "mock" study session per mock per tab, tracked in sessionStorage so reloads and
 * React strict-mode double effects don't start duplicates.
 */
const key = (mockId: string) => `mnemo:mock-study:${mockId}`;
const PENDING = "pending";

function read(mockId: string): string | null {
  try {
    return window.sessionStorage.getItem(key(mockId));
  } catch {
    return null;
  }
}

function write(mockId: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key(mockId));
    else window.sessionStorage.setItem(key(mockId), value);
  } catch {
    // Storage unavailable (private mode): best effort only.
  }
}

export function ensureMockStudySession(mockId: string): void {
  if (read(mockId)) return;
  write(mockId, PENDING);
  startStudySession("mock")
    .then((s) => {
      // The mock may have been finished while the request was in flight.
      if (read(mockId) === PENDING) write(mockId, s.id);
      else void endStudySession(s.id).catch(() => undefined);
    })
    .catch(() => write(mockId, null));
}

export async function endMockStudySession(mockId: string): Promise<void> {
  const id = read(mockId);
  if (!id) return;
  write(mockId, null);
  if (id === PENDING) return;
  try {
    await endStudySession(id);
  } catch {
    // Best effort; sessions are capped server-side.
  }
}
