import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openPokerDb } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../src/domain/catalog/shipped';
import { drawPack, eligibleCards, giftPackCards, giftPackReady, isCollectible, mulberry32, packDefinitions, packOnSale } from '../src/domain/economy/packs';

const { catalog: cat, rejected } = buildCatalog([baseBundle(), ...shippedExpansions()]);
const rg = [...cat.cards.values()].filter((c) => c.setId === 'RG');
const gift = packDefinitions.find((p) => p.packDefId === 'RG-GIFT-1')!;
const grab = packDefinitions.find((p) => p.packDefId === 'ALL-BOOSTER-3')!;

describe('Regifted (RG): the gift-only Christmas pack', () => {
  it('loads 4 new creatures and 4 gift-only holo cards with approved art', () => {
    expect(rejected).toEqual([]);
    expect(rg.map((c) => c.name)).toEqual(['Delaybird', 'Snoverdone', 'Tanglelight', 'Stallter']);
    for (const id of ['PM-C0056', 'PM-C0057', 'PM-C0058', 'PM-C0059']) expect(cat.creatures.has(id)).toBe(true);
    expect(rg.every((c) => c.availability === 'gift' && c.format === 'holo')).toBe(true);
    expect(cat.assets.get('RG-PACK-001')?.status).toBe('approved');
  });
  it('is never sold: not in the shop, not buyable one at a time, never in the Grab Bag', () => {
    expect(rg.some((c) => isCollectible(c, 'production') || isCollectible(c, 'demo'))).toBe(false);
    expect(packOnSale(cat, gift, 'production')).toBe(false);
    expect(packOnSale(cat, gift, 'demo')).toBe(false);
    const grabCards = eligibleCards(cat, grab.setIds, 'production');
    expect(grabCards.some((c) => c.setId === 'RG')).toBe(false);
    const drawn = Array.from({ length: 300 }, (_, i) => drawPack(grab, grabCards, mulberry32(i))).flat();
    expect(drawn.some((id) => id.startsWith('RG-'))).toBe(false);
  });
  it('every gift pack holds all four cards, one of each', () => {
    expect(giftPackReady(cat, gift)).toBe(true);
    for (let i = 0; i < 5; i++) expect(drawPack(gift, giftPackCards(cat, gift), mulberry32(i))).toEqual(['RG-001', 'RG-002', 'RG-003', 'RG-004']);
  });
  it('waits until every card has approved art', () => {
    const { catalog: c2 } = buildCatalog([baseBundle(), ...shippedExpansions()]);
    c2.assets.set('RG-003-ART', { ...c2.assets.get('RG-003-ART')!, status: 'planned' });
    expect(giftPackReady(c2, gift)).toBe(false);
  });
  it('the admin gift arrives as one Regifted pack with all four cards; buying a card is refused', async () => {
    const db = await openPokerDb('regifted-1');
    await repo.applyAdminGift(db, cat, { id: 'g1', kind: 'pack', amount: 1, packDefId: 'RG-GIFT-1', note: 'Merry Christmas' }, 'production', mulberry32(1));
    const packs = await db.getAll('packs') as { packDefId: string; cardIds: string[]; label: string }[];
    expect(packs).toHaveLength(1);
    expect(packs[0]).toMatchObject({ packDefId: 'RG-GIFT-1', cardIds: ['RG-001', 'RG-002', 'RG-003', 'RG-004'] });
    expect(packs[0].label).toBe('Regifted Gift Pack');
    await expect(repo.buyCard(db, cat, 'RG-001', 'production', 'r1')).rejects.toThrow(/not available/);
    await expect(repo.redeemPack(db, cat, 'RG-GIFT-1', 'production', 'r2', mulberry32(2))).rejects.toThrow(/not available/);
  });
});
