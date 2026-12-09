import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../src/domain/catalog/shipped';
import { achievementOf, metAchievements } from '../src/domain/economy/achievements';
import { isCollectible } from '../src/domain/economy/packs';
import { PACKS, SUBJECT_GROUPS } from '../src/domain/training/catalog';
import type { StudySession } from '../src/domain/study/types';

const built = buildCatalog([baseBundle(), ...shippedExpansions()]);
const catalog = built.catalog;
const finished = (packs: string[]) => packs.map((p, i) => ({ id: `S-${i}`, trainingPackId: p, status: 'completed', cursor: 5 }) as unknown as StudySession);
/** The catalog with these cards' art marked approved. */
function withArt(ids: string[]) {
  const c = { ...catalog, assets: new Map(catalog.assets) };
  for (const id of ids) { const a = c.assets.get(`${id}-ART`)!; c.assets.set(a.asset_id, { ...a, status: 'approved' }); }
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
    const all = finished(PACKS.map((p) => p.id));
    expect(metAchievements(catalog, { sessions: all }).map((m) => m.card.cardId)).not.toContain('ACH-003');
  });

  it('needs every pack in the subject finished', () => {
    const c = withArt(['ACH-003', 'ACH-007', 'ACH-010']);
    const texas = SUBJECT_GROUPS.find((g) => g.id === 'tg-texas')!.packs;
    const ids = (s: StudySession[]) => metAchievements(c, { sessions: s }).map((m) => m.card.cardId);
    expect(ids(finished(texas.slice(1)))).not.toContain('ACH-003');
    expect(ids(finished(texas))).toContain('ACH-003');
    expect(ids(finished(['solar-system', 'moon-phases']))).toEqual(expect.arrayContaining(['ACH-007']));
    expect(ids(finished(texas))).not.toContain('ACH-010');
    expect(ids(finished(PACKS.map((p) => p.id)))).toContain('ACH-010');
    // An unfinished (abandoned) practice doesn't count.
    const open = finished(texas).map((s) => ({ ...s, status: 'active' }) as StudySession);
    expect(ids(open)).not.toContain('ACH-003');
  });
});
