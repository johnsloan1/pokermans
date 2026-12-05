import { describe, expect, it } from 'vitest';
import { grantsForAttempt, sessionBonus, sessionStats, balanceOf } from '../src/domain/economy/rewards';
import { packOdds, drawPack, packDefinitions, mulberry32, eligibleCards } from '../src/domain/economy/packs';
import { buildCatalog, mergeBundle } from '../src/domain/catalog/loader';
import { baseBundle } from '../src/domain/catalog/shipped';
import type { Attempt } from '../src/domain/study/types';
import type { CatalogBundle } from '../src/domain/catalog/types';
import expansion from './fixtures/expansion-synthetic.json';

const att = (p: Partial<Attempt>): Attempt => ({ id: 'a', sessionId: 's', questionId: 'q', questionRevision: 1, promptSnapshot: '', response: '', result: 'correct', gradingOrigin: 'deterministic', assisted: false, cycle: 1, firstInCycle: true, ts: '', ...p });

describe('reward rules', () => {
  it('quiz: attempt +1, independent correct +1, keyed per question and cycle', () => {
    const g = grantsForAttempt(att({}), 'quiz', false);
    expect(g.map((x) => [x.key, x.delta])).toEqual([['attempt:q:c1', 1], ['correct:q:c1', 1]]);
  });
  it('wrong answers earn the attempt point and never deduct', () => {
    const g = grantsForAttempt(att({ result: 'incorrect' }), 'quiz', false);
    expect(g).toHaveLength(1);
    expect(g.every((x) => x.delta > 0)).toBe(true);
  });
  it('skips earn nothing; hints block the independent point', () => {
    expect(grantsForAttempt(att({ result: 'skipped' }), 'quiz', false)).toEqual([]);
    expect(grantsForAttempt(att({ assisted: true }), 'quiz', false).map((x) => x.reason)).toEqual(['quiz_attempt']);
  });
  it('later attempts in the same cycle reuse keys (no new points)', () => {
    const first = grantsForAttempt(att({}), 'quiz', false).map((x) => x.key);
    const again = grantsForAttempt(att({ id: 'b', firstInCycle: false }), 'quiz', false).map((x) => x.key);
    expect(again.every((k) => first.includes(k))).toBe(true);
  });
  it('recovery bonus +2 once', () => {
    const g = grantsForAttempt(att({ cycle: 2 }), 'quiz', true);
    expect(g.find((x) => x.reason === 'recovery_bonus')).toMatchObject({ delta: 2, key: 'recover:q:c2' });
  });
  it('flashcards: +1 per rated review per cycle', () => {
    expect(grantsForAttempt(att({ result: 'self_known', gradingOrigin: 'self' }), 'flashcards', false).map((x) => [x.key, x.delta])).toEqual([['fc:q:c1', 1]]);
  });
  it('session bonus needs 5 distinct valid attempts and fresh evidence', () => {
    const five = [1, 2, 3, 4, 5].map((i) => att({ questionId: 'q' + i }));
    expect(sessionBonus('s', sessionStats(five, { finishedSelection: true, endedVoluntarily: true, openEnded: false }))?.delta).toBe(5);
    expect(sessionBonus('s', sessionStats(five.slice(0, 4), { finishedSelection: true, endedVoluntarily: true, openEnded: false }))).toBeNull();
    expect(sessionBonus('s', sessionStats(five, { finishedSelection: false, endedVoluntarily: true, openEnded: false }))).toBeNull();
    expect(sessionBonus('s', sessionStats(five, { finishedSelection: false, endedVoluntarily: true, openEnded: true }))?.key).toBe('session:s');
    const stale = five.map((a) => ({ ...a, firstInCycle: false }));
    expect(sessionBonus('s', sessionStats(stale, { finishedSelection: true, endedVoluntarily: true, openEnded: false }))).toBeNull();
    const skips = five.map((a) => ({ ...a, result: 'skipped' as const }));
    expect(sessionBonus('s', sessionStats(skips, { finishedSelection: true, endedVoluntarily: true, openEnded: false }))).toBeNull();
  });
  it('balance separates total earned from spendable', () => {
    expect(balanceOf([{ delta: 30 }, { delta: -20 }, { delta: 4 }])).toEqual({ balance: 14, totalEarned: 34, totalSpent: 20 });
  });
});

describe('pack odds and draws', () => {
  const def = packDefinitions[0];
  const base = buildCatalog([baseBundle()]).catalog;
  it('production mode: only released cards (finished art) are collectible; none released means purchase refused', () => {
    const real = eligibleCards(base, def.setIds, 'production');
    expect(real.length).toBeGreaterThan(0);
    expect(real.every((c) => c.availability === 'released')).toBe(true);
    expect(packOdds(def, real).available).toBe(true);
    const none = structuredClone(base);
    for (const [id, c] of none.cards) none.cards.set(id, { ...c, availability: 'planned' });
    const o = packOdds(def, eligibleCards(none, def.setIds, 'production'));
    expect(o.available).toBe(false);
    expect(o.reason).toBeTruthy();
  });
  it('normalises odds, dropping rarities with no cards (no uncommons exist)', () => {
    const o = packOdds(def, eligibleCards(base, def.setIds, 'demo'));
    expect(o.available).toBe(true);
    expect(o.slots[0].rarities).toEqual([{ rarity: 'common', probability: 1, cardCount: 21 }]);
    expect(o.slots[1].rarities.map((r) => [r.rarity, r.probability])).toEqual([['rare', 0.7], ['ultra_rare', 0.3]]);
  });
  it('uses the fallback pool when the special pool is empty', () => {
    const commons = eligibleCards(base, def.setIds, 'demo').filter((c) => c.rarity === 'common');
    const o = packOdds(def, commons);
    expect(o.slots[1].usedPool).toBe('base');
    expect(o.slots[1].note).toMatch(/fallback/);
  });
  it('draws are deterministic for a seed and respect slots', () => {
    const cards = eligibleCards(base, def.setIds, 'demo');
    const a = drawPack(def, cards, mulberry32(42));
    expect(a).toEqual(drawPack(def, cards, mulberry32(42)));
    expect(a).toHaveLength(3);
    expect(a.slice(0, 2).every((id) => base.cards.get(id)!.rarity === 'common')).toBe(true);
    expect(['rare', 'ultra_rare']).toContain(base.cards.get(a[2])!.rarity);
  });
  it('observed frequencies match the displayed odds', () => {
    const cards = eligibleCards(base, def.setIds, 'demo');
    const r = mulberry32(7); let ultra = 0; const N = 4000;
    for (let i = 0; i < N; i++) if (base.cards.get(drawPack(def, cards, r)[2])!.rarity === 'ultra_rare') ultra++;
    expect(ultra / N).toBeGreaterThan(0.27);
    expect(ultra / N).toBeLessThan(0.33);
  });
  it('released expansion cards become collectible in production without code changes', () => {
    const cat = mergeBundle(base, expansion as CatalogBundle);
    expect(eligibleCards(cat, ['SX'], 'production').map((c) => c.cardId)).toEqual(['SX-001', 'SX-002', 'SX-003']);
  });
});
