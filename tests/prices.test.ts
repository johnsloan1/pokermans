import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { callJson, call } from '../src/adapters/sync/api';
import { refreshShopPrices } from '../src/adapters/sync/prices';
import { openPokerDb } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle } from '../src/domain/catalog/shipped';
import { mulberry32, packCost, packDefinitions } from '../src/domain/economy/packs';
import { cleanPrices, setShopPrices, shopPrices } from '../src/domain/economy/prices';
import { directPrice, exchangeValue } from '../src/domain/economy/rewards';

const catalog = buildCatalog([baseBundle()]).catalog;
const fm = packDefinitions.find((p) => p.packDefId === 'FM-BOOSTER-3')!;
afterEach(() => setShopPrices(null));

describe('shop prices', () => {
  it('keeps only whole numbers from 0 to 9999', () => {
    expect(cleanPrices({ packs: { A: 5, B: -1, C: 2.5, D: '7', E: 10000 }, cards: { holo: 0 }, junk: { x: 1 } }))
      .toEqual({ packs: { A: 5 }, cards: { holo: 0 }, exchange: {} });
    expect(cleanPrices('nope')).toEqual({ packs: {}, cards: {}, exchange: {} });
  });

  it('uses the admin price where set and the default everywhere else', () => {
    expect(packCost(fm)).toBe(20);
    expect(directPrice('holo')).toBe(30);
    setShopPrices({ packs: { 'FM-BOOSTER-3': 35 }, cards: { holo: 12 }, exchange: { standard: 6 } });
    expect(packCost(fm)).toBe(35);
    expect(directPrice('holo')).toBe(12);
    expect(directPrice('standard')).toBe(20);
    expect(exchangeValue('standard')).toBe(6);
    expect(exchangeValue('holo')).toBe(8);
  });

  it('charges the admin price when a pack or card is bought', async () => {
    const db = await openPokerDb('prices1');
    // Make everything free, then buy: the balance doesn't move.
    setShopPrices({ packs: { 'FM-BOOSTER-3': 0 }, cards: { standard: 0 } });
    const p = await repo.redeemPack(db, catalog, 'FM-BOOSTER-3', 'demo', 'r1', mulberry32(3));
    expect(p.cost).toBe(0);
    await repo.buyCard(db, catalog, 'FM-001', 'demo', 'b1');
    expect((await repo.balance(db)).balance).toBe(0);
    // Raise the price above the balance: refused without charging.
    setShopPrices({ packs: { 'FM-BOOSTER-3': 50 } });
    await expect(repo.redeemPack(db, catalog, 'FM-BOOSTER-3', 'demo', 'r2', mulberry32(3))).rejects.toThrow(/costs 50/);
  });

  it('admin sets prices on the server and players pick them up; only the admin can change them', async () => {
    const env = testEnv();
    const anyone = client(env);
    expect((await callJson<{ prices: unknown }>(anyone, 'GET', '/api/shop/prices')).prices).toEqual({ packs: {}, cards: {}, exchange: {} });
    expect((await call(anyone, 'POST', '/api/admin/prices', { json: { prices: { packs: { 'FM-BOOSTER-3': 1 } } } })).status).toBe(401);

    const admin = client(env, '198.51.100.1');
    await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
    const saved = await callJson<{ prices: unknown }>(admin, 'POST', '/api/admin/prices', { json: { prices: { packs: { 'FM-BOOSTER-3': 25, bad: -3 }, cards: { illustration_rare: 60 } } } });
    expect(saved.prices).toEqual({ packs: { 'FM-BOOSTER-3': 25 }, cards: { illustration_rare: 60 }, exchange: {} });

    await refreshShopPrices(anyone);
    expect(shopPrices().packs['FM-BOOSTER-3']).toBe(25);
    expect(packCost(fm)).toBe(25);
    expect(directPrice('illustration_rare')).toBe(60);
  });
});
