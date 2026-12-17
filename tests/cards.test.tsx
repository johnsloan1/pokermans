import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CardFront } from '../src/components/cards/CardFront';
import { CardBack } from '../src/components/cards/CardBack';
import { CardGrid } from '../src/components/cards/CardGrid';
import { drawPack, eligibleCards, mulberry32, packDefinitions, packOdds, packOnSale, packSetIds } from '../src/domain/economy/packs';
import { HiddenCard } from '../src/components/cards/HiddenCard';
import { dexProgress } from '../src/domain/catalog/dex';
import { buildCatalog, cardsForCreature, mergeBundle } from '../src/domain/catalog/loader';
import { isArtApproved } from '../src/domain/catalog/registries';
import { baseBundle, shippedExpansions } from '../src/domain/catalog/shipped';
import { EDGE_CASES } from '../src/features/collection/CardGallery';
import expansion from './fixtures/expansion-synthetic.json';
import type { CatalogBundle } from '../src/domain/catalog/types';

const catalog = mergeBundle(buildCatalog([baseBundle()]).catalog, expansion as CatalogBundle);
const html = (id: string) => renderToStaticMarkup(<CardFront card={catalog.cards.get(id)!} catalog={catalog} />);

describe('card renderer', () => {
  it('renders standard, holo and full-art formats from the card snapshot', () => {
    const std = html('FM-001');
    expect(std).toContain('Chickapu');
    expect(std).toContain('Butt Bolt');
    expect(std).toContain('Also takes 30 damage, every time.');
    expect(std).toContain('layout-standard');
    expect(std).not.toContain('class="foil"');
    expect(html('FM-022')).toContain('is-foil');
    expect(html('FM-043')).toContain('layout-full');
  });
  it('unapproved art shows a labelled placeholder, never an image', () => {
    const c = structuredClone(catalog);
    c.assets.set('FM-001-ART', { ...c.assets.get('FM-001-ART')!, status: 'planned' });
    const out = renderToStaticMarkup(<CardFront card={c.cards.get('FM-001')!} catalog={c} />);
    expect(out).toContain('Art pending');
    expect(out).not.toMatch(/<img[^>]+cards\/FM/);
  });
  it('approved art resolves through the manifest path', () => {
    const c = structuredClone(catalog);
    c.assets.set('FM-001-ART', { ...c.assets.get('FM-001-ART')!, status: 'approved' });
    const out = renderToStaticMarkup(<CardFront card={c.cards.get('FM-001')!} catalog={c} />);
    expect(out).toMatch(/<img[^>]+src="[^"]*art\/assets\/cards\/FM\/FM-001\.webp(\?[^"]*)?"/);
  });
  it('handles edge cases: long text, unknown type/rarity/format, trainer and environment kinds, missing asset', () => {
    for (const card of EDGE_CASES) {
      const out = renderToStaticMarkup(<CardFront card={card} catalog={catalog} />);
      expect(out).toContain(card.name.slice(0, 20));
    }
    const long = renderToStaticMarkup(<CardFront card={EDGE_CASES[0]} catalog={catalog} />);
    expect(long).toMatch(/dense-[23]/);
    const unknown = renderToStaticMarkup(<CardFront card={EDGE_CASES[1]} catalog={catalog} />);
    expect(unknown).toContain('Plasma (unknown type)');
    expect(unknown).toContain('Mythic Plus (unlisted rarity)');
    expect(html('SX-003')).toContain('Peer Review');
  });
  it('the card back is identical for every card', () => {
    expect(renderToStaticMarkup(<CardBack catalog={catalog} />)).toBe(renderToStaticMarkup(<CardBack catalog={catalog} />));
    expect(renderToStaticMarkup(<CardBack catalog={catalog} />)).toContain('/art/assets/shared/card_back.jpg'); // the approved, installed back
  });
});

describe('cards you have not found yet', () => {
  const card = catalog.cards.get('FM-001')!;
  const secrets = (out: string) => {
    expect(out).toContain('Chickapu');
    for (const leak of ['Butt Bolt', 'Also takes 30 damage', 'cards/FM', 'Common', 'Standard', 'layout-']) expect(out).not.toContain(leak);
    expect(out).not.toMatch(/rarity-mark|type-icon/);
  };
  it('the shop shows only the name on the card back', () => {
    secrets(renderToStaticMarkup(<HiddenCard card={card} catalog={catalog} />));
  });
  it('the binder and PokerDex show only the name on a plain silhouette, the same for every card', () => {
    const a = renderToStaticMarkup(<HiddenCard card={card} catalog={catalog} look="silhouette" />);
    secrets(a);
    const b = renderToStaticMarkup(<HiddenCard card={catalog.cards.get('FM-043')!} catalog={catalog} look="silhouette" />);
    expect(a.replace(/Chickapu/g, '')).toBe(b.replaceAll(catalog.cards.get('FM-043')!.name, ''));
  });
  it('a binder grid never draws or opens a card you do not own', () => {
    const out = renderToStaticMarkup(<CardGrid items={[{ card, owned: false }, { card: catalog.cards.get('FM-022')!, owned: true, quantity: 2 }]} catalog={catalog} onOpen={() => {}} />);
    const hidden = out.split('</li>')[0];
    expect(hidden).not.toMatch(/Butt Bolt|cards\/FM|card-front|rarity-mark/);
    expect(out.match(/card-button/g)).toHaveLength(1);
    expect(out).toContain('not found yet');
  });
});

describe('PokerDex progress', () => {
  const cards = [...catalog.cards.values()].filter((c) => c.creatureId === card0().creatureId);
  function card0() { return catalog.cards.get('FM-001')!; }
  it('locked with no cards, unlocked with one, complete with all of them', () => {
    expect(cards.length).toBeGreaterThan(1);
    const own = (ids: string[]) => new Map(ids.map((id) => [id, { quantity: 1 }]));
    expect(dexProgress(cards, own([]))).toMatchObject({ unlocked: false, complete: false, owned: 0 });
    expect(dexProgress(cards, own([cards[0].cardId]))).toMatchObject({ unlocked: true, complete: false, owned: 1 });
    expect(dexProgress(cards, own(cards.map((c) => c.cardId)))).toMatchObject({ unlocked: true, complete: true });
    expect(dexProgress(cards, new Map([[cards[0].cardId, { quantity: 0 }]])).unlocked).toBe(false);
    expect(dexProgress([], own([])).complete).toBe(false);
  });
});

describe('Bad Matchups battle set', () => {
  const full = buildCatalog([baseBundle(), ...shippedExpansions()]);
  const bm = [...full.catalog.cards.values()].filter((c) => c.setId === 'BM');
  it('loads 21 battle cards, every creature in exactly two, each released only once its art is in', () => {
    expect(full.rejected).toEqual([]);
    expect(bm).toHaveLength(21);
    for (const c of bm) {
      expect(c.kind).toBe('battle');
      expect(c.availability, c.cardId).toBe(isArtApproved(full.catalog.assets.get(c.artAssetId!)?.status) ? 'released' : 'planned');
    }
    const count = new Map<string, number>();
    for (const c of bm) for (const id of [c.creatureId!, c.opponentId!]) count.set(id, (count.get(id) ?? 0) + 1);
    const fm = [...full.catalog.creatures.keys()].filter((id) => id <= 'PM-C0021');
    expect(fm).toHaveLength(21);
    for (const id of fm) expect(count.get(id), id).toBe(2);
  });
  it('shows under both creatures, renders both names, and planned cards never block PokerDex completion', () => {
    const cards = cardsForCreature(planCards(planCards(full.catalog, 'BM'), 'RL'), 'PM-C0003'); // Squirtleak: first-named in none, opponent in two
    expect(cards.filter((c) => c.setId === 'BM').map((c) => c.cardId).sort()).toEqual(['BM-012', 'BM-018']);
    const own = new Map(cards.filter((c) => c.setId === 'FM').map((c) => [c.cardId, { quantity: 1 }]));
    expect(dexProgress(cards, own)).toMatchObject({ complete: true, total: 3 });
    const out = renderToStaticMarkup(<CardFront card={full.catalog.cards.get('BM-018')!} catalog={full.catalog} />);
    expect(out).toContain('Chickapu vs. Squirtleak');
    expect(out).toContain('Double knockout');
  });
});

describe('boosters: per-series and all-series', () => {
  // Start from "no battle card has art yet", whatever has been installed since.
  const full = planCards(buildCatalog([baseBundle(), ...shippedExpansions()]).catalog, 'BM');
  const def = (id: string) => packDefinitions.find((p) => p.packDefId === id)!;
  it('the Bad Matchups booster stays off sale until the whole set is released, then draws only Bad Matchups', () => {
    const bmIds = [...full.cards.values()].filter((c) => c.setId === 'BM').map((c) => c.cardId);
    expect(packOnSale(full, def('BM-BOOSTER-3'), 'production')).toBe(false);
    expect(packOnSale(releaseCards(full, bmIds.slice(0, 20)), def('BM-BOOSTER-3'), 'production')).toBe(false);
    const released = releaseCards(full, bmIds);
    expect(packOnSale(released, def('BM-BOOSTER-3'), 'production')).toBe(true);
    expect(eligibleCards(released, def('BM-BOOSTER-3').setIds, 'production').every((c) => c.setId === 'BM')).toBe(true);
  });
  it('the Grab Bag booster draws from every series, picking up new ones automatically, never achievements', () => {
    const grab = def('ALL-BOOSTER-3');
    expect(packOnSale(full, grab, 'production')).toBe(true);
    expect(packSetIds(full, grab, 'production').sort()).toEqual(['FM', 'ST']);
    const released = releaseCards(full, ['BM-001']);
    expect(packSetIds(released, grab, 'production').sort()).toEqual(['BM', 'FM', 'ST']);
    const ids = new Set(Array.from({ length: 200 }, (_, i) => drawPack(grab, eligibleCards(released, grab.setIds, 'production'), mulberry32(i))).flat());
    expect(ids.has('BM-001')).toBe(true);
    expect([...ids].some((id) => id.startsWith('ACH'))).toBe(false);
  });
});

function planCards(c: ReturnType<typeof buildCatalog>['catalog'], setId: string) {
  const cards = new Map(c.cards);
  for (const [id, card] of cards) if (card.setId === setId) cards.set(id, { ...card, availability: 'planned' });
  return { ...c, cards };
}

function releaseCards(c: ReturnType<typeof buildCatalog>['catalog'], ids: string[]) {
  const cards = new Map(c.cards);
  for (const id of ids) cards.set(id, { ...cards.get(id)!, availability: 'released' });
  return { ...c, cards };
}

describe('Second Thoughts (ST)', () => {
  const { catalog: cat, rejected } = buildCatalog([baseBundle(), ...shippedExpansions()]);
  const st = [...cat.cards.values()].filter((c) => c.setId === 'ST');
  const def = packDefinitions.find((p) => p.packDefId === 'ST-BOOSTER-3')!;
  it('loads 30 new creatures and 51 cards, all released with approved art', () => {
    expect(rejected).toEqual([]);
    expect(st).toHaveLength(51);
    expect(st.every((c) => c.availability === 'released')).toBe(true);
    for (let n = 23; n <= 52; n++) expect(cat.creatures.has(`PM-C00${n}`)).toBe(true);
    expect(cat.sets.get('ST')?.advertisedCardCount).toBe(46);
    expect(st.filter((c) => c.collectorNumber > 46).map((c) => c.rarity).sort()).toEqual(['error', 'error', 'error', 'legendary', 'legendary']);
  });
  it('sells its own booster, whose special slot can hold a legendary or a misprint', () => {
    expect(packOnSale(cat, def, 'production')).toBe(true);
    const special = packOdds(def, eligibleCards(cat, def.setIds, 'production')).slots[1].rarities;
    expect(Object.fromEntries(special.map((r) => [r.rarity, r.probability]))).toEqual({ rare: 0.6, ultra_rare: 0.28, error: 0.08, legendary: 0.04 });
    const ids = new Set(Array.from({ length: 400 }, (_, i) => drawPack(def, eligibleCards(cat, def.setIds, 'production'), mulberry32(i))).flat());
    expect([...ids].every((id) => id.startsWith('ST-'))).toBe(true);
    expect(['ST-047', 'ST-048'].some((id) => ids.has(id))).toBe(true);
    expect(['ST-049', 'ST-050', 'ST-051'].some((id) => ids.has(id))).toBe(true);
  });
});
