import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DB_NAME, openPokerDb, type DB } from '../adapters/storage/db';
import type { PlayerInfo } from '../adapters/sync/api';
import { SyncEngine, type SyncStatus } from '../adapters/sync/sync';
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
  /** Signed-in player and online save status; null when playing on this device only. */
  account: AccountState | null;
}

export interface AccountState {
  player: PlayerInfo;
  status: SyncStatus;
  error: string | null;
  lastSavedAt: string | null;
  syncNow: () => Promise<void>;
  signOut: (force?: boolean) => Promise<{ ok: boolean; message?: string }>;
}

export interface AccountProps {
  player: PlayerInfo;
  makeEngine: (db: DB, getCatalog: () => Catalog) => SyncEngine;
  /** Called after the online save is up to date (or force) and local data is cleared. */
  onSignedOut: () => void;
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

export function AppProvider({ children, dbName = DB_NAME, account }: { children: ReactNode; dbName?: string; account?: AccountProps }) {
  const [db, setDb] = useState<DB | null>(null);
  const engineRef = useRef<SyncEngine | null>(null);
  const catalogRef = useRef<Catalog | null>(null);
  const [sync, setSync] = useState<{ status: SyncStatus; error: string | null; lastSavedAt: string | null }>({ status: 'idle', error: null, lastSavedAt: null });
  const [loadingMsg, setLoadingMsg] = useState('Loading PokerMans…');
  const [error, setError] = useState<string | null>(null);
  const [catalogState, setCatalogState] = useState<{ catalog: Catalog; rejected: AppState['catalogRejected'] } | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [balance, setBalance] = useState({ balance: 0, totalEarned: 0, totalSpent: 0 });
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const d = await openPokerDb(dbName);
        // No built-in sample quizzes: only the player's own material. Clear old samples.
        await repo.removeDemoStudy(d);
        if (account) {
          const engine = account.makeEngine(d, () => catalogRef.current!);
          engineRef.current = engine;
          engine.onChange(() => setSync({ status: engine.status, error: engine.lastError, lastSavedAt: engine.lastSavedAt }));
          catalogRef.current = (await loadCatalog(d)).catalog;
          setLoadingMsg(`Loading ${account.player.name}'s game…`);
          // Offline is fine: play continues on this device and saves when the connection is back.
          try {
            await engine.syncAll();
            // The online save may still hold old samples: clear them there too.
            if (await repo.removeDemoStudy(d)) await engine.push();
          } catch { /* status shows the problem */ }
        }
        setSettings(await repo.getSettings(d));
        const c = await loadCatalog(d);
        catalogRef.current = c.catalog;
        setCatalogState({ catalog: c.catalog, rejected: c.rejected });
        setDb(d);
        if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Storage is unavailable.');
      }
    })();
  }, []);

  useEffect(() => { if (db) repo.balance(db).then(setBalance); }, [db, version]);

  // Online save: upload a couple of seconds after any change, and check for news when the app comes back into view.
  const reloadFromDb = useCallback(async () => {
    if (!db) return;
    setSettings(await repo.getSettings(db));
    const c = await loadCatalog(db);
    catalogRef.current = c.catalog;
    setCatalogState({ catalog: c.catalog, rejected: c.rejected });
    setVersion((v) => v + 1);
  }, [db]);
  useEffect(() => {
    const engine = engineRef.current;
    if (!db || !engine || version === 0) return;
    const t = setTimeout(() => { engine.push().then(() => { if (engine.resetSeen) { engine.resetSeen = false; void reloadFromDb(); } }).catch(() => {}); }, 2000);
    return () => clearTimeout(t);
  }, [db, version, reloadFromDb]);
  useEffect(() => {
    const engine = engineRef.current;
    if (!db || !engine) return;
    const onVis = () => {
      if (document.visibilityState === 'visible') engine.syncAll().then((changed) => { if (changed) reloadFromDb(); }).catch(() => {});
      else engine.push().catch(() => {});
    };
    const onOnline = () => engine.syncAll().then((changed) => { if (changed) reloadFromDb(); }).catch(() => {});
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') engine.syncAll().then((changed) => { if (changed) reloadFromDb(); }).catch(() => {}); }, 5 * 60_000);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onOnline); clearInterval(timer); };
  }, [db, reloadFromDb]);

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
      reloadCatalog: async () => { const c = await loadCatalog(db); catalogRef.current = c.catalog; setCatalogState({ catalog: c.catalog, rejected: c.rejected }); refresh(); },
      account: account && engineRef.current ? {
        player: account.player, ...sync,
        syncNow: async () => { const changed = await engineRef.current!.syncAll(); if (changed) await reloadFromDb(); },
        signOut: async (force = false) => {
          const engine = engineRef.current!;
          try { await engine.push(); } catch (e) {
            if (!force) return { ok: false, message: (e as Error).message };
          }
          // Leave nothing behind on a shared device: the online save is the copy that matters now.
          db.close();
          engine.forget();
          await new Promise<void>((res) => { const r = indexedDB.deleteDatabase(dbName); r.onsuccess = r.onerror = r.onblocked = () => res(); });
          account.onSignedOut();
          return { ok: true };
        },
      } : null,
    };
  }, [db, catalogState, settings, balance, version, refresh, toast, account, sync, reloadFromDb, dbName]);

  if (error) return <div className="fatal" role="alert"><h1>PokerMans can't open its storage</h1><p>{error}</p><p>Private browsing modes sometimes block storage. Try a normal window. Nothing has been deleted.</p></div>;
  if (!value) return <div className="loading" role="status">{loadingMsg}</div>;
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
