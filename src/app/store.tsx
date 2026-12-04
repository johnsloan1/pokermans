import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { openPokerDb, type DB } from '../adapters/storage/db';
import * as repo from '../adapters/storage/repo';
import { buildCatalog } from '../domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../domain/catalog/shipped';
import type { Catalog, CatalogBundle, ValidationIssue } from '../domain/catalog/types';
import type { Settings } from '../domain/settings';
import { DEFAULT_SETTINGS } from '../domain/settings';
import { rewardsConfig } from '../domain/economy/rewards';
import type { InventoryMode } from '../domain/economy/packs';

interface AppState {
  db: DB;
  catalog: Catalog;
  catalogRejected: { bundleId: string; issues: ValidationIssue[] }[];
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  balance: { balance: number; totalEarned: number; totalSpent: number };
  /** Bump to make screens re-read data after a write. */
  version: number;
  refresh: () => void;
  mode: InventoryMode;
  currency: { label: string; short: string };
  toast: (msg: string) => void;
  reloadCatalog: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

async function loadCatalog(db: DB) {
  const userBundles = (await db.getAll('catalogExt')) as CatalogBundle[];
  return buildCatalog([baseBundle(), ...shippedExpansions(), ...userBundles]);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalogState, setCatalogState] = useState<{ catalog: Catalog; rejected: AppState['catalogRejected'] } | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [balance, setBalance] = useState({ balance: 0, totalEarned: 0, totalSpent: 0 });
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const d = await openPokerDb();
        await repo.seedDemo(d);
        setSettings(await repo.getSettings(d));
        const c = await loadCatalog(d);
        setCatalogState({ catalog: c.catalog, rejected: c.rejected });
        setDb(d);
        if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Storage is unavailable.');
      }
    })();
  }, []);

  useEffect(() => { if (db) repo.balance(db).then(setBalance); }, [db, version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const toast = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  // Apply accessibility settings to the document.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--text-scale', String(settings.textScale));
    const reduce = settings.reducedMotion === 'on' || (settings.reducedMotion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    root.dataset.reducedMotion = reduce ? 'true' : 'false';
    root.dataset.contrast = settings.highContrast ? 'high' : 'normal';
  }, [settings]);

  const value = useMemo<AppState | null>(() => {
    if (!db || !catalogState) return null;
    return {
      db, catalog: catalogState.catalog, catalogRejected: catalogState.rejected, settings, balance, version, refresh, toast,
      mode: settings.demoMode ? 'demo' : 'production',
      currency: rewardsConfig.currency,
      updateSettings: async (patch) => { setSettings(await repo.saveSettings(db, patch)); refresh(); },
      reloadCatalog: async () => { const c = await loadCatalog(db); setCatalogState({ catalog: c.catalog, rejected: c.rejected }); refresh(); },
    };
  }, [db, catalogState, settings, balance, version, refresh, toast]);

  if (error) return <div className="fatal" role="alert"><h1>PokerMans can't open its storage</h1><p>{error}</p><p>Private browsing modes sometimes block storage. Try a normal window. Nothing has been deleted.</p></div>;
  if (!value) return <div className="loading" role="status">Loading PokerMans…</div>;
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast">{t.msg}</div>)}
      </div>
    </Ctx.Provider>
  );
}

/** Re-run an async loader whenever app data changes. */
export function useData<T>(load: (db: DB) => Promise<T>, deps: unknown[] = []): T | undefined {
  const { db, version } = useApp();
  const [data, setData] = useState<T>();
  useEffect(() => {
    let live = true;
    load(db).then((d) => { if (live) setData(d); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, ...deps]);
  return data;
}

export function newRequestId(prefix: string) { return `${prefix}-${crypto.randomUUID()}`; }

export function cryptoRand(): () => number {
  return () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
}
