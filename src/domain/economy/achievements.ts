import type { CardDefinition, Catalog } from '../catalog/types';
import type { Attempt, StudySession } from '../study/types';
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

export interface AchievementFacts {
  sessions: StudySession[];
  /** Answers given in Training Ground practice (other attempts may be left out). */
  attempts?: Attempt[];
}

/** Different questions a subject card needs answered right in that subject's practice. */
export const SUBJECT_CARD_CORRECT = 10;

/**
 * Different questions answered right (without a hint) in Training Ground
 * practice, for each subject group. Answering the same question right again
 * doesn't add to it.
 */
export function subjectCorrect(f: AchievementFacts): Map<string, number> {
  const packOf = new Map(f.sessions.filter((s) => s.trainingPackId).map((s) => [s.id, s.trainingPackId!]));
  const right = new Map<string, Set<string>>();
  for (const a of f.attempts ?? []) {
    const pack = packOf.get(a.sessionId);
    if (!pack || a.result !== 'correct' || a.assisted) continue;
    if (!right.has(pack)) right.set(pack, new Set());
    right.get(pack)!.add(a.questionId);
  }
  return new Map(SUBJECT_GROUPS.map((g) => [g.id, g.packs.reduce((n, p) => n + (right.get(p)?.size ?? 0), 0)]));
}
const SUBJECTS = SUBJECT_GROUPS.filter((g) => g.id !== 'tg-graduate');

const RULES: Record<string, (f: AchievementFacts) => boolean> = {
  /** Finished a whole study round (any activity) for the first time. */
  'first-session': (f) => f.sessions.some((s) => s.status === 'completed' && s.cursor > 0),
  // Subject cards: 10 different questions right in that subject's Training Ground practice.
  ...Object.fromEntries(SUBJECTS.map((g) => [g.id, (f: AchievementFacts) => (subjectCorrect(f).get(g.id) ?? 0) >= SUBJECT_CARD_CORRECT])),
  // The capstone: 10 right in every subject.
  'tg-graduate': (f) => { const n = subjectCorrect(f); return SUBJECTS.every((g) => (n.get(g.id) ?? 0) >= SUBJECT_CARD_CORRECT); },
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
