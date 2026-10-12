/**
 * C++ vs Python syntax comparison (server-only). Pairs come from the content keys in
 * content/flashcards.json (`syntax.<pair>.cpp` <-> `syntax.<pair>.python`, see ./pairing.ts), mapped to row
 * ids with flashcardId(key); only cards that actually exist in the DB are shown.
 */
import "server-only";
import { flashcardId } from "@/db/seed/content-schema";
import flashcardsContent from "../../../content/flashcards.json";
import { pairSyntaxCards, parseSyntaxKey, type PairingResult } from "./pairing";
import { getVisibleFlashcardsByIds } from "./queries";
import type { FlashcardView } from "./types";

/** Syntax-card keys from the bundled content file. */
export function syntaxContentKeys(): string[] {
  return (flashcardsContent as { key: string }[]).map((c) => c.key).filter((k) => parseSyntaxKey(k) !== null);
}

export async function getSyntaxComparison(userId: string): Promise<PairingResult<FlashcardView>> {
  const keys = syntaxContentKeys();
  const idByKey = new Map(keys.map((k) => [k, flashcardId(k)]));
  const cards = await getVisibleFlashcardsByIds(userId, [...idByKey.values()]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const items: { key: string; card: FlashcardView }[] = [];
  for (const [key, id] of idByKey) {
    const card = byId.get(id);
    // Only seeded syntax cards whose language matches the key are paired.
    if (card && card.deck === "syntax" && card.language === parseSyntaxKey(key)?.language) items.push({ key, card });
  }
  return pairSyntaxCards(items);
}
