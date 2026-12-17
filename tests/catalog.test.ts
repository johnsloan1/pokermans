import { isArtApproved } from '../src/domain/catalog/registries';
import { catalogWithUnfinishedCard } from './helpers/catalog';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { baseBundle } from '../src/domain/catalog/shipped';
import { buildCatalog, mergeBundle, validateBundle, diffBundle, cardsInSet, CatalogError } from '../src/domain/catalog/loader';
import { isSafeAssetPath, parseCsv, parseManifest } from '../src/domain/catalog/manifest';
import { typeInfo, rarityInfo, formatInfo, kindInfo } from '../src/domain/catalog/registries';
import expansion from './fixtures/expansion-synthetic.json';
import type { CatalogBundle } from '../src/domain/catalog/types';

const original = (f: string) => JSON.parse(readFileSync(new URL(`../src/content/catalog/${f}`, import.meta.url), 'utf8'));

describe('internal fields never reach the website', () => {
  it('inspiration notes are stripped from the bundled catalog', async () => {
    const { baseBundle } = await import('../src/domain/catalog/shipped');
    expect(JSON.stringify(baseBundle().creatures)).not.toContain('inspirationInternal');
    const { stripInternalFields } = await import('../scripts/stripInternal');
    expect(stripInternalFields({ a: [{ inspirationInternal: 'x', name: 'y' }] })).toEqual({ a: [{ name: 'y' }] });
  });
});

describe('base catalog', () => {
  const { catalog, rejected } = buildCatalog([baseBundle()]);
  it('loads the supplied catalog without errors', () => {
    expect(rejected).toEqual([]);
    expect(catalog.creatures.size).toBe(21);
    expect(catalog.cards.size).toBe(63);
    expect(catalog.sets.get('FM')?.title).toBe('First Mistakes');
  });
  it('keeps every supplied ID unchanged', () => {
    expect([...catalog.creatures.keys()]).toEqual(original('CREATURE_CATALOG.json').creatures.map((c: any) => c.creatureId));
    expect([...catalog.cards.keys()]).toEqual(original('CARD_CATALOG.json').cards.map((c: any) => c.cardId));
    // Only availability changes: FM-001's art is approved, so it is released (owner rule, 2026-12-05).
    expect(catalog.cards.get('FM-001')).toEqual({ ...original('CARD_CATALOG.json').cards[0], availability: 'released' });
  });
  it('releases exactly the cards whose card art is approved', () => {
    const released = [...catalog.cards.values()].filter((c) => c.availability === 'released').map((c) => c.cardId);
    const approved = [...catalog.cards.values()].filter((c) => isArtApproved(catalog.assets.get(c.artAssetId!)!.status)).map((c) => c.cardId);
    expect(released).toEqual(approved);
    expect(released).toEqual(expect.arrayContaining(['FM-001', 'FM-022', 'FM-043']));
    expect(released).toHaveLength(catalog.cards.size); // every card has finished art (2026-12-06)
    expect(catalogWithUnfinishedCard('FM-056').cards.get('FM-056')!.availability).toBe('planned');
  });
  it('resolves every card art asset through the manifest', () => {
    for (const c of catalog.cards.values()) expect(catalog.assets.get(c.artAssetId!), c.cardId).toBeTruthy();
    // 136 supplied rows + 8 host portraits, 6 environment backgrounds, 12 UI icons, 13 type icons, 6 rarity icons three holo textures and the app icon added in ASSET_MANIFEST.supplement.csv + 17 host sprites + 21 Bad Matchups card art slots and 2 pack wrappers (planned) + Second Thoughts: 90 creature sheets, 51 card art slots and 1 pack wrapper + Training Ground loading picture and nav icon (planned) + subject cards: 9 card art slots and 9 sheets for 3 new creatures + Regifted: 12 creature sheets, 4 card art slots and 1 pack wrapper
    expect(catalog.assets.size).toBe(433);
    for (const id of ['ENV-EXPEDITION_OUTDOOR', 'ENV-LEAGUE_ARENA', 'ENV-TUTORING_ROOM', 'PM-C0001-SPRITE-HAPPY', 'PM-C0001-SPRITE-CONFUSED',
      'HUMAN-MAYO-PORTRAIT', 'HUMAN-MUSTARD-PORTRAIT', 'HUMAN-PEPPER-PORTRAIT', 'FM-PACK-001', 'FM-PACK-021', 'UI-TYPE-AIR']) {
      expect(isArtApproved(catalog.assets.get(id)?.status), id).toBe(true);
    }
    expect([...catalog.assets.values()].filter((a) => a.role === 'portrait')).toHaveLength(8);
  });
  it('orders by collector number, not array index', () => {
    const set = cardsInSet(catalog, 'FM');
    expect(set[0].cardId).toBe('FM-001');
    expect(set.map((c) => c.collectorNumber)).toEqual([...set.map((c) => c.collectorNumber)].sort((a, b) => a - b));
  });
});

describe('expansions are data-only', () => {
  const base = buildCatalog([baseBundle()]).catalog;
  it('imports a synthetic second set and a 22nd creature', () => {
    const next = mergeBundle(base, expansion as CatalogBundle);
    expect(next.creatures.size).toBe(22);
    expect(next.cards.size).toBe(66);
    expect(next.sets.has('SX')).toBe(true);
    expect(next.cards.get('FM-001')).toEqual(base.cards.get('FM-001'));
    expect(base.cards.size).toBe(63); // input not mutated
  });
  it('previews a diff before commit', () => {
    const d = diffBundle(base, expansion as CatalogBundle);
    expect(d.addCreatures).toEqual(['PM-C0022']);
    expect(d.addCards).toEqual(['SX-001', 'SX-002', 'SX-003']);
    expect(d.conflicts).toEqual([]);
  });
  it('rejects collisions with existing IDs', () => {
    const bad = { ...expansion, bundleId: 'x', creatures: [{ ...expansion.creatures[0], creatureId: 'PM-C0001' }] } as CatalogBundle;
    expect(() => mergeBundle(base, bad)).toThrow(CatalogError);
  });
  it('rejects malformed IDs, dangling references and unsafe asset paths', () => {
    const mk = (patch: Partial<CatalogBundle>) => validateBundle({ ...(expansion as CatalogBundle), ...patch }, base).filter((i) => i.level === 'error').map((i) => i.message).join('|');
    expect(mk({ cards: [{ ...expansion.cards[0], cardId: 'bad id' } as any] })).toMatch(/malformed cardId/);
    expect(mk({ cards: [{ ...expansion.cards[0], creatureId: 'PM-C9999' } as any] })).toMatch(/does not exist/);
    expect(mk({ cards: [{ ...expansion.cards[0], setId: 'NOPE' } as any] })).toMatch(/setId "NOPE" does not exist/);
    expect(mk({ assets: [{ ...expansion.assets[0], path: '../../etc/passwd' } as any] })).toMatch(/unsafe/);
    expect(mk({ assets: [{ ...expansion.assets[0], path: '/Users/x/a.png' } as any] })).toMatch(/unsafe/);
    expect(mk({ assets: [{ ...expansion.assets[0], path: 'https://evil.example/a.png' } as any] })).toMatch(/unsafe/);
    expect(mk({ schemaVersion: 99 })).toMatch(/Unsupported schemaVersion/);
  });
  it('a bad bundle does not block the base catalog', () => {
    const { catalog, rejected } = buildCatalog([baseBundle(), { bundleId: 'broken', schemaVersion: 1, cards: [{ cardId: 'X' } as any] }]);
    expect(catalog.cards.size).toBe(63);
    expect(rejected[0].bundleId).toBe('broken');
  });
});

describe('manifest', () => {
  it('parses quoted CSV fields with commas', () => {
    expect(parseCsv('a,b\n1,"x, ""y"""\n')).toEqual([['a', 'b'], ['1', 'x, "y"']]);
    const rows = parseManifest(readFileSync(new URL('../src/content/catalog/ASSET_MANIFEST.csv', import.meta.url), 'utf8'));
    expect(rows.find((r) => r.asset_id === 'FM-001-ART')?.notes).toBe('Confident wings spread in sunny meadow, sparks near tail.');
  });
  it('validates safe relative paths', () => {
    expect(isSafeAssetPath('assets/cards/FM/FM-001.webp')).toBe(true);
    for (const p of ['', '../x.png', 'a/../b.png', '/abs.png', 'C:/x.png', 'file:x', 'a\\b.png', 'a//b.png', 'a b.png']) expect(isSafeAssetPath(p), p).toBe(false);
  });
});

describe('registries fall back gracefully', () => {
  it('unknown values get labelled fallbacks', () => {
    expect(typeInfo('electric').known).toBe(true);
    expect(typeInfo('plasma')).toMatchObject({ known: false, label: 'Plasma (unknown type)' });
    expect(rarityInfo('mythic').known).toBe(false);
    expect(formatInfo('gold').layout).toBe('standard');
    expect(kindInfo('trainer').needsCreature).toBe(false);
    expect(rarityInfo('ultra_rare').label).toBe('Unnecessarily Rare');
  });
});
