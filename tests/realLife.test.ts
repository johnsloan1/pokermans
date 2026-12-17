import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../src/domain/catalog/shipped';
import { drawPack, eligibleCards, mulberry32, packDefinitions, packOnSale, packSetIds } from '../src/domain/economy/packs';

const { catalog: cat, rejected } = buildCatalog([baseBundle(), ...shippedExpansions()]);
const rl = [...cat.cards.values()].filter((c) => c.setId === 'RL').sort((a, b) => a.collectorNumber - b.collectorNumber);
const fmHolo = [...cat.cards.values()].filter((c) => c.setId === 'FM' && c.format === 'holo').sort((a, b) => a.collectorNumber - b.collectorNumber);
const pack = packDefinitions.find((p) => p.packDefId === 'RL-BOOSTER-3')!;
const grab = packDefinitions.find((p) => p.packDefId === 'ALL-BOOSTER-3')!;

describe('Real Life (RL): photo-real First Mistakes', () => {
  it('has one released photo-real card per First Mistakes creature, in the same order, with approved art', () => {
    expect(rejected).toEqual([]);
    expect(rl).toHaveLength(21);
    expect(rl.map((c) => c.creatureId)).toEqual(fmHolo.map((c) => c.creatureId));
    for (const [i, c] of rl.entries()) {
      expect(c.format).toBe('photo_real');
      expect(c.rarity).toBe('legendary');
      expect(c.availability).toBe('released');
      expect(c.moves).toEqual(fmHolo[i].moves);
      expect(cat.assets.get(c.artAssetId!)?.status).toBe('approved');
    }
    expect(cat.assets.get('RL-PACK-001')?.status).toBe('approved');
  });

  it('is sold in its own 3-card pack that only draws Real Life cards', () => {
    expect(pack.cost).toBe(40);
    expect(packOnSale(cat, pack, 'production')).toBe(true);
    const cards = eligibleCards(cat, pack.setIds, 'production');
    const drawn = Array.from({ length: 200 }, (_, i) => drawPack(pack, cards, mulberry32(i)));
    expect(drawn.every((p) => p.length === 3 && p.every((id) => id.startsWith('RL-')))).toBe(true);
  });

  it('never turns up in the Grab Bag, and the Grab Bag does not list it', () => {
    expect(packSetIds(cat, grab, 'production')).not.toContain('RL');
    const cards = eligibleCards(cat, grab.setIds, 'production');
    const drawn = Array.from({ length: 300 }, (_, i) => drawPack(grab, cards, mulberry32(i))).flat();
    expect(drawn.some((id) => id.startsWith('RL-'))).toBe(false);
  });
});
