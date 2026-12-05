import type { CardDefinition } from './types';

/**
 * PokerDex progress for one creature: unlocked once you own any of its cards,
 * complete (concept art revealed) once you own every one of them.
 */
export function dexProgress(cards: CardDefinition[], owned: Map<string, { quantity: number }>): { owned: number; total: number; unlocked: boolean; complete: boolean } {
  const have = cards.filter((c) => (owned.get(c.cardId)?.quantity ?? 0) > 0).length;
  return { owned: have, total: cards.length, unlocked: have > 0, complete: cards.length > 0 && have === cards.length };
}
