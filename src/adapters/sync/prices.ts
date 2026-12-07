import { useEffect, useSyncExternalStore } from 'react';
import { browserApi, callJson, type Api } from './api';
import { setShopPrices, shopPrices, subscribeShopPrices, type ShopPrices } from '../../domain/economy/prices';

/** Fetches the admin's shop prices. Offline or without a server, the last saved copy (or the defaults) stays in use. */
export async function refreshShopPrices(api: Api = browserApi()): Promise<void> {
  try { setShopPrices((await callJson<{ prices: unknown }>(api, 'GET', '/api/shop/prices')).prices); } catch { /* keep what we have */ }
}

/** Re-renders when the prices change, and checks the server for new prices when the page opens. */
export function useShopPrices(): ShopPrices {
  useEffect(() => { void refreshShopPrices(); }, []);
  return useSyncExternalStore(subscribeShopPrices, shopPrices);
}
