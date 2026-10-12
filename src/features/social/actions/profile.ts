"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS } from "@/lib/language";
import { getSharedSolution, type SharedSolution } from "../profile/queries";

const input = z.object({
  ownerId: z.uuid(),
  problemId: z.uuid(),
  language: z.enum(LANGUAGE_IDS),
});

/** A friend's (or your own) latest solved code for a problem, if they share solutions. */
export async function loadSharedSolution(raw: unknown): Promise<SharedSolution | null> {
  const user = await getCurrentUser();
  const { ownerId, problemId, language } = input.parse(raw);
  return getSharedSolution(user.id, ownerId, problemId, language);
}
