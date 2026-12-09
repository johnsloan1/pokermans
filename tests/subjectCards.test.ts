import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../src/domain/catalog/shipped';
import { achievementOf, metAchievements, type AchievementFacts } from '../src/domain/economy/achievements';
import { isCollectible } from '../src/domain/economy/packs';
import { PACKS, SUBJECT_GROUPS } from '../src/domain/training/catalog';
import type { Attempt, StudySession } from '../src/domain/study/types';

const built = buildCatalog([baseBundle(), ...shippedExpansions()]);
const catalog = built.catalog;
let n = 0;
/** One practice session on a pack with `right` different questions answered right. */
function practice(pack: string, right: number): AchievementFacts {
  const id = `S-${n++}`;
  const sessions = [{ id, trainingPackId: pack, status: 'completed', cursor: right }] as unknown as StudySession[];
  const attempts = Array.from({ length: right }, (_, i) => ({ id: `${id}-${i}`, sessionId: id, questionId: `${pack}-q${i}`, result: 'correct', assisted: false }) as unknown as Attempt);
  return { sessions, attempts };
}
const merge = (...fs: AchievementFacts[]): AchievementFacts => ({ sessions: fs.flatMap((f) => f.sessions), attempts: fs.flatMap((f) => f.attempts ?? []) });
/** 10 right in the first pack of every subject (but `skip`). */
const everySubject = (right: number, skip?: string) =>
  merge(...SUBJECT_GROUPS.filter((g) => g.id !== 'tg-graduate' && g.id !== skip).map((g) => practice(g.packs[0], right)));
/** The catalog with these cards' art marked approved. */
function withArt(ids: string[], status = 'approved') {
  const c = { ...catalog, assets: new Map(catalog.assets) };
  for (const id of ids) { const a = c.assets.get(`${id}-ART`)!; c.assets.set(a.asset_id, { ...a, status }); }
  return c;
}

describe('subject cards', () => {
  it('loads without problems', () => expect(built.rejected).toEqual([]));

  it('has an earned-only card for every subject group, and every pack is in a group', () => {
    for (const g of SUBJECT_GROUPS) {
      const card = [...catalog.cards.values()].find((c) => achievementOf(c)?.id === g.id);
      expect(card, g.id).toBeTruthy();
      expect(isCollectible(card!, 'production')).toBe(false);
      expect(g.packs.length).toBeGreaterThan(0);
    }
    const grouped = new Set(SUBJECT_GROUPS.filter((g) => g.id !== 'tg-graduate').flatMap((g) => g.packs));
    expect(PACKS.filter((p) => !grouped.has(p.id)).map((p) => p.id)).toEqual([]);
  });

  it('waits for the card art even when the rule is met', () => {
    const ids = metAchievements(withArt(['ACH-003'], 'planned'), everySubject(10)).map((m) => m.card.cardId);
    expect(ids).not.toContain('ACH-003');
    expect(ids).toContain('ACH-002');
  });

  it('needs 10 different questions right in the subject, without hints', () => {
    const c = withArt(['ACH-003', 'ACH-007', 'ACH-010']);
    const ids = (f: AchievementFacts) => metAchievements(c, f).map((m) => m.card.cardId);
    expect(ids(practice('texas-eras', 9))).not.toContain('ACH-003');
    expect(ids(practice('texas-eras', 10))).toContain('ACH-003');
    // Spread over several Texas pictures counts too.
    expect(ids(merge(practice('texas-rivers', 4), practice('texas-places', 6)))).toContain('ACH-003');
    // The same question right twice counts once.
    const twice = practice('texas-eras', 9);
    twice.attempts!.push({ ...twice.attempts![0], id: 'again' });
    expect(ids(twice)).not.toContain('ACH-003');
    // Hints and wrong answers don't count.
    const hinted = practice('texas-eras', 10);
    hinted.attempts![0] = { ...hinted.attempts![0], assisted: true };
    expect(ids(hinted)).not.toContain('ACH-003');
    const wrong = practice('texas-eras', 10);
    wrong.attempts![0] = { ...wrong.attempts![0], result: 'incorrect' };
    expect(ids(wrong)).not.toContain('ACH-003');
    // Answers outside the Training Ground don't count.
    const study = practice('texas-eras', 10);
    study.sessions[0] = { ...study.sessions[0], trainingPackId: undefined };
    expect(ids(study)).not.toContain('ACH-003');
    expect(ids(practice('moon-phases', 10))).toContain('ACH-007');
  });

  it('gives the last card for 10 right in every subject', () => {
    const c = withArt(['ACH-010']);
    const ids = (f: AchievementFacts) => metAchievements(c, f).map((m) => m.card.cardId);
    expect(ids(everySubject(10))).toContain('ACH-010');
    expect(ids(everySubject(10, 'tg-space'))).not.toContain('ACH-010');
  });
});
