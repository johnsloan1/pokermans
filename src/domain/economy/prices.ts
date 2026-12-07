/**
 * Shop prices the admin has changed. Anything not listed here uses the default price from
 * packs.v1.json / rewards.v1.json. The server keeps the admin's prices; each device keeps the
 * last copy it saw, so the shop still shows the admin's prices offline.
 */
export interface ShopPrices {
  /** Booster pack price by packDefId. */
  packs: Record<string, number>;
  /** "Pick a specific card" price by card format (standard, holo, illustration_rare). */
  cards: Record<string, number>;
  /** Research Points paid for trading in one spare card, by card format. */
  exchange: Record<string, number>;
}

export const MAX_PRICE = 9999;
const STORE_KEY = 'pokermans.shopPrices.v1';

export function emptyPrices(): ShopPrices { return { packs: {}, cards: {}, exchange: {} }; }

/** Keeps only whole numbers from 0 to MAX_PRICE under short keys; drops everything else. */
export function cleanPrices(raw: unknown): ShopPrices {
  const out = emptyPrices();
  if (!raw || typeof raw !== 'object') return out;
  for (const group of ['packs', 'cards', 'exchange'] as const) {
    const g = (raw as Record<string, unknown>)[group];
    if (!g || typeof g !== 'object') continue;
    for (const [k, v] of Object.entries(g as Record<string, unknown>)) {
      if (k.length > 64 || typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_PRICE) continue;
      out[group][k] = v;
    }
  }
  return out;
}

let current: ShopPrices = load();
const listeners = new Set<() => void>();

function load(): ShopPrices {
  try { return cleanPrices(JSON.parse(globalThis.localStorage?.getItem(STORE_KEY) ?? 'null')); } catch { return emptyPrices(); }
}

export function shopPrices(): ShopPrices { return current; }

export function setShopPrices(p: unknown) {
  const next = cleanPrices(p);
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  try { globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* storage full or blocked: keep in memory */ }
  listeners.forEach((l) => l());
}

export function subscribeShopPrices(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }
