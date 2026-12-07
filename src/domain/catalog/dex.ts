import type { CardDefinition } from './types';

/**
 * PokerDex progress for one creature: unlocked once you own any of its cards,
 * complete (concept art revealed) once you own every one of them.
 */
export function dexProgress(cards: CardDefinition[], owned: Map<string, { quantity: number }>): { owned: number; total: number; unlocked: boolean; complete: boolean } {
  const has = (c: CardDefinition) => (owned.get(c.cardId)?.quantity ?? 0) > 0;
  // Cards still waiting for their art can't be collected yet, so they don't count against completion.
  const counted = cards.filter((c) => c.availability !== 'planned' || has(c));
  const have = counted.filter(has).length;
  return { owned: have, total: counted.length, unlocked: have > 0, complete: counted.length > 0 && have === counted.length };
}
