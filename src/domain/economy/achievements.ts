import type { CardDefinition, Catalog } from '../catalog/types';
import type { StudySession } from '../study/types';

/**
 * Achievement cards: earned by doing something, never from packs, the shop or
 * exchange (their availability is "earned", which isn't collectible). Each card
 * carries `achievement: { id, title, text }`; the rule for each id lives here.
 */
export interface AchievementInfo { id: string; title: string; text: string }

export function achievementOf(card: CardDefinition): AchievementInfo | null {
  const a = card.achievement as Partial<AchievementInfo> | undefined;
  return a && typeof a.id === 'string' && typeof a.title === 'string' && typeof a.text === 'string' ? { id: a.id, title: a.title, text: a.text } : null;
}

export function isEarnedOnly(card: CardDefinition): boolean {
  return card.availability === 'earned';
}

export interface AchievementFacts { sessions: StudySession[] }

const RULES: Record<string, (f: AchievementFacts) => boolean> = {
  /** Finished a whole study round (any activity) for the first time. */
  'first-session': (f) => f.sessions.some((s) => s.status === 'completed' && s.cursor > 0),
};

/** Achievement cards whose rule is met by these facts. Unknown ids never unlock. */
export function metAchievements(catalog: Catalog, facts: AchievementFacts): { card: CardDefinition; info: AchievementInfo }[] {
  const out: { card: CardDefinition; info: AchievementInfo }[] = [];
  for (const card of catalog.cards.values()) {
    const info = achievementOf(card);
    if (info && RULES[info.id]?.(facts)) out.push({ card, info });
  }
  return out;
}
