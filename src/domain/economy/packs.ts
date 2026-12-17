import packsJson from '../../content/config/packs.v1.json';
import type { Catalog, CardDefinition } from '../catalog/types';
import { isArtApproved, releaseInfo } from '../catalog/registries';
import { shopPrices } from './prices';

export interface PoolDef { weights: Record<string, number>; fallback?: string }
export interface PackDefinition {
  packDefId: string;
  version: number;
  label: string;
  setIds: string[];
  wrapperAssetId?: string;
  /** Optional decorative wrapper variants; which one a pack shows never affects its contents. */
  wrapperAssetIds?: string[];
  cost: number;
  releaseState: string;
  slots: { pool: string; count: number }[];
  pools: Record<string, PoolDef>;
  /**
   * with_replacement: each slot draws by rarity odds.
   * one_of_each: the pack holds every card of its sets once, in collector order.
   */
  drawRule: 'with_replacement' | 'one_of_each';
  /** Stay off sale until every card in the pack's sets is out (a new set's own booster). */
  wholeSetFirst?: boolean;
  /** Never sold: only the admin can send it, as a gift. It holds the sets' gift-only cards. */
  giftOnly?: boolean;
}

export const packDefinitions: PackDefinition[] = packsJson.packs as unknown as PackDefinition[];

/** What a pack costs now: the admin's price if one is set, else the default in packs.v1.json. */
export function packCost(def: PackDefinition): number {
  return shopPrices().packs[def.packDefId] ?? def.cost;
}

export type InventoryMode = 'demo' | 'production';

/** Collectible = released, or (demo mode only) planned. Retired cards stay owned but aren't sold. */
export function isCollectible(card: CardDefinition, mode: InventoryMode): boolean {
  if (releaseInfo(card.availability).collectible) return true;
  return mode === 'demo' && card.availability === 'planned';
}

/** A pack whose setIds contain this draws from every set (new sets join automatically). */
export const ALL_SETS = '*';

export function eligibleCards(catalog: Catalog, setIds: string[], mode: InventoryMode): CardDefinition[] {
  const all = setIds.includes(ALL_SETS);
  const s = new Set(setIds);
  return [...catalog.cards.values()].filter((c) => (all || s.has(c.setId)) && isCollectible(c, mode));
}

/** The sets a pack actually draws from right now (for "*", every set with collectible cards in a rarity
 *  the pack's pools can draw, so the Grab Bag doesn't list a set whose rarities it never pulls). */
export function packSetIds(catalog: Catalog, def: PackDefinition, mode: InventoryMode): string[] {
  const drawable = new Set(Object.values(def.pools ?? {}).flatMap((p) => Object.entries(p.weights).filter(([, w]) => w > 0).map(([r]) => r)));
  return [...new Set(eligibleCards(catalog, def.setIds, mode).filter((c) => drawable.has(c.rarity)).map((c) => c.setId))];
}

/** On sale: released, with cards to draw (and, for wholeSetFirst packs, the whole set out). */
export function packOnSale(catalog: Catalog, def: PackDefinition, mode: InventoryMode): boolean {
  if (def.releaseState !== 'released' || def.giftOnly) return false;
  const cards = eligibleCards(catalog, def.setIds, mode);
  if (def.wholeSetFirst) {
    const sets = new Set(def.setIds);
    const all = [...catalog.cards.values()].filter((c) => sets.has(c.setId) && c.availability !== 'earned' && c.availability !== 'gift');
    if (!all.length || cards.length < all.length) return false;
  }
  return packOdds(def, cards).available;
}

export interface SlotOdds {
  slotIndex: number;
  pool: string;
  usedPool: string | null;
  count: number;
  /** Normalised probability per rarity (rarities with no eligible cards removed). */
  rarities: { rarity: string; probability: number; cardCount: number }[];
  note?: string;
}

/**
 * Computes the real normalised odds per slot. If a pool has no eligible cards in
 * any of its rarities, its fallback pool is used. A slot with no usable pool
 * makes the whole pack unavailable.
 */
export function packOdds(def: PackDefinition, cards: CardDefinition[]): { slots: SlotOdds[]; available: boolean; reason?: string } {
  const byRarity = new Map<string, number>();
  for (const c of cards) byRarity.set(c.rarity, (byRarity.get(c.rarity) ?? 0) + 1);
  const slots: SlotOdds[] = [];
  let available = true;
  let reason: string | undefined;
  def.slots.forEach((slot, i) => {
    let poolName: string | undefined = slot.pool;
    const visited = new Set<string>();
    let note: string | undefined;
    while (poolName && !visited.has(poolName)) {
      visited.add(poolName);
      const pool: PoolDef | undefined = def.pools[poolName];
      if (!pool) { poolName = undefined; break; }
      const entries: [string, number][] = Object.entries(pool.weights).filter(([r, w]) => w > 0 && (byRarity.get(r) ?? 0) > 0);
      const total = entries.reduce((s, [, w]) => s + w, 0);
      if (total > 0) {
        slots.push({
          slotIndex: i, pool: slot.pool, usedPool: poolName, count: slot.count, note,
          rarities: entries.map(([r, w]) => ({ rarity: r, probability: w / total, cardCount: byRarity.get(r) ?? 0 })),
        });
        return;
      }
      note = `No eligible cards in "${poolName}" pool; using fallback "${pool.fallback ?? 'none'}".`;
      poolName = pool.fallback;
    }
    available = false;
    reason = `Nothing is available for the "${slot.pool}" slot yet.`;
    slots.push({ slotIndex: i, pool: slot.pool, usedPool: null, count: slot.count, rarities: [], note });
  });
  if (cards.length === 0) { available = false; reason = 'No cards in this pack\'s set(s) are collectible yet.'; }
  return { slots, available, reason };
}

/** Deterministic PRNG (mulberry32) so draws can be tested; the app seeds from crypto. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draw card IDs for a pack. With replacement: duplicates are possible. */
/** Gift-only cards (availability 'gift'): never sold, never in other packs; they come in a gift pack. */
export function isGiftOnly(card: CardDefinition): boolean {
  return card.availability === 'gift';
}

/** The gift-only cards a gift pack can hold right now: its sets' gift cards whose art is approved. */
export function giftPackCards(catalog: Catalog, def: PackDefinition): CardDefinition[] {
  const sets = new Set(def.setIds);
  return [...catalog.cards.values()].filter((c) => sets.has(c.setId) && isGiftOnly(c) && !!c.artAssetId && isArtApproved(catalog.assets.get(c.artAssetId)?.status));
}

/** A gift pack can be sent once every gift card in its sets has approved art. */
export function giftPackReady(catalog: Catalog, def: PackDefinition): boolean {
  if (!def.giftOnly) return false;
  const sets = new Set(def.setIds);
  const all = [...catalog.cards.values()].filter((c) => sets.has(c.setId) && isGiftOnly(c));
  return all.length > 0 && giftPackCards(catalog, def).length === all.length;
}

export function drawPack(def: PackDefinition, cards: CardDefinition[], rand: () => number): string[] {
  if (def.drawRule === 'one_of_each') {
    if (!cards.length) throw new Error('This pack has no cards yet.');
    return [...cards].sort((a, b) => a.setId.localeCompare(b.setId) || a.collectorNumber - b.collectorNumber).map((c) => c.cardId);
  }
  const odds = packOdds(def, cards);
  if (!odds.available) throw new Error(odds.reason ?? 'Pack unavailable');
  const byRarity = new Map<string, CardDefinition[]>();
  for (const c of [...cards].sort((a, b) => a.cardId.localeCompare(b.cardId))) {
    const arr = byRarity.get(c.rarity) ?? [];
    arr.push(c);
    byRarity.set(c.rarity, arr);
  }
  const out: string[] = [];
  for (const slot of odds.slots) {
    for (let n = 0; n < slot.count; n++) {
      let r = rand();
      let chosen = slot.rarities[slot.rarities.length - 1].rarity;
      for (const x of slot.rarities) { if (r < x.probability) { chosen = x.rarity; break; } r -= x.probability; }
      const pool = byRarity.get(chosen)!;
      out.push(pool[Math.floor(rand() * pool.length)].cardId);
    }
  }
  return out;
}

export function packSize(def: PackDefinition): number {
  return def.slots.reduce((s, x) => s + x.count, 0);
}

/** Decorative wrapper for a pack: a stable variant per pack instance (by id hash), else the default. */
export function wrapperFor(def: PackDefinition | undefined, instanceId?: string): string | undefined {
  if (!def) return undefined;
  const list = def.wrapperAssetIds?.length ? def.wrapperAssetIds : def.wrapperAssetId ? [def.wrapperAssetId] : [];
  if (!list.length) return undefined;
  if (!instanceId) return def.wrapperAssetId ?? list[0];
  let h = 0;
  for (const ch of instanceId) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}
