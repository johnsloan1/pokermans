import type { CardDefinition, Catalog } from '../catalog/types';
import type { StudySession } from '../study/types';
import { isArtApproved } from '../catalog/registries';
import { SUBJECT_GROUPS } from '../training/catalog';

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

/** Training Ground packs this player has finished a practice set on. */
export function finishedPacks(sessions: StudySession[]): Set<string> {
  return new Set(sessions.filter((s) => s.trainingPackId && s.status === 'completed' && s.cursor > 0).map((s) => s.trainingPackId!));
}

const RULES: Record<string, (f: AchievementFacts) => boolean> = {
  /** Finished a whole study round (any activity) for the first time. */
  'first-session': (f) => f.sessions.some((s) => s.status === 'completed' && s.cursor > 0),
  // Subject cards: practice finished on every Training Ground pack in the group.
  ...Object.fromEntries(SUBJECT_GROUPS.map((g) => [g.id, (f: AchievementFacts) => {
    const done = finishedPacks(f.sessions);
    return g.packs.length > 0 && g.packs.every((p) => done.has(p));
  }])),
};

/** Achievement cards whose rule is met by these facts. Unknown ids never unlock. */
export function metAchievements(catalog: Catalog, facts: AchievementFacts): { card: CardDefinition; info: AchievementInfo }[] {
  const out: { card: CardDefinition; info: AchievementInfo }[] = [];
  for (const card of catalog.cards.values()) {
    const info = achievementOf(card);
    // A card waits for its art: once the picture is approved, anyone who has met the rule gets it.
    if (card.artAssetId && !isArtApproved(catalog.assets.get(card.artAssetId)?.status)) continue;
    if (info && RULES[info.id]?.(facts)) out.push({ card, info });
  }
  return out;
}
