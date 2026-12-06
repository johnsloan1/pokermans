import type { DB } from '../storage/db';
import { applyRestore, decode, encode, exportBackup, planRestore, type BackupFile } from '../storage/backup';
import * as repo from '../storage/repo';
import type { Catalog } from '../../domain/catalog/types';
import type { InventoryMode } from '../../domain/economy/packs';
import { balanceOf, type LedgerEntry } from '../../domain/economy/rewards';
import type { Attempt, Question, StudySession, Subject, Unit } from '../../domain/study/types';
import { ApiError, b64urlJson, call, callJson, gunzip, gzip, type Api } from './api';

/**
 * Keeps one player's local IndexedDB in step with their save on the server.
 *
 * - The save is the normal backup format WITHOUT source files, gzipped.
 * - Source files (photos/PDFs) are uploaded once each and downloaded when missing.
 * - Optimistic concurrency: every upload names the revision it was based on; the
 *   server refuses it if another device saved meanwhile. We then take the server
 *   copy, add back anything new from this device (records with new ids, ledger
 *   entries by key, never duplicated), and upload again.
 * - Admin gifts are applied locally exactly once (keyed by gift id) and then confirmed.
 */

export interface KV { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }

export function browserKV(): KV {
  const mem = new Map<string, string>();
  const ls = typeof localStorage !== 'undefined' ? localStorage : null;
  return {
    get: (k) => { try { return ls ? ls.getItem(k) : mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
    set: (k, v) => { try { if (ls) ls.setItem(k, v); else mem.set(k, v); } catch { mem.set(k, v); } },
    remove: (k) => { try { ls?.removeItem(k); } catch { /* ignore */ } mem.delete(k); },
  };
}
export function memoryKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'error';

export interface PlayerSummary {
  balance: number; totalEarned: number;
  uniqueCards: number; totalCards: number; demoMode: boolean;
  subjects: number; units: number; questions: number;
  attempts: number; correct: number; sessionsFinished: number;
  lastStudiedAt: string | null; unopenedPacks: number;
}

export async function summarise(db: DB): Promise<PlayerSummary> {
  const [ledger, own, subjects, units, questions, attempts, sessions, packs, settings] = await Promise.all([
    db.getAll('ledger') as Promise<LedgerEntry[]>,
    db.getAll('ownership') as Promise<repo.Ownership[]>,
    db.getAll('subjects') as Promise<Subject[]>,
    db.getAll('units') as Promise<Unit[]>,
    db.getAll('questions') as Promise<Question[]>,
    db.getAll('attempts') as Promise<Attempt[]>,
    db.getAll('sessions') as Promise<StudySession[]>,
    db.getAll('packs') as Promise<repo.PackInstance[]>,
    repo.getSettings(db),
  ]);
  const mode: InventoryMode = settings.demoMode ? 'demo' : 'production';
  const mine = own.filter((o) => o.mode === mode && o.quantity > 0);
  const b = balanceOf(ledger);
  return {
    balance: b.balance, totalEarned: b.totalEarned,
    uniqueCards: mine.length, totalCards: mine.reduce((n, o) => n + o.quantity, 0), demoMode: settings.demoMode,
    subjects: subjects.filter((s) => !s.archived).length,
    units: units.filter((u) => !u.archived).length,
    questions: questions.filter((q) => q.status === 'approved').length,
    attempts: attempts.length,
    correct: attempts.filter((a) => a.result === 'correct' || a.result === 'self_known').length,
    sessionsFinished: sessions.filter((s) => s.status !== 'active').length,
    lastStudiedAt: attempts.reduce<string | null>((m, a) => (!m || a.ts > m ? a.ts : m), null),
    unopenedPacks: packs.filter((p) => p.status !== 'opened').length,
  };
}

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** epoch: the admin "reset progress" count this device has caught up with. */
interface SyncState { rev: number; hash: string | null; epoch?: number }

export interface SyncOptions {
  api: Api;
  db: DB;
  playerId: string;
  kv?: KV;
  /** Needed to apply gifted packs. */
  getCatalog?: () => Catalog;
  rand?: () => number;
}

export class SyncEngine {
  status: SyncStatus = 'idle';
  lastError: string | null = null;
  lastSavedAt: string | null = null;
  /** Set when a push found (and caught up with) a progress reset: the app should reload what it shows. */
  resetSeen = false;
  private listeners = new Set<() => void>();
  private chain: Promise<unknown> = Promise.resolve();
  private kv: KV;
  private key: string;

  constructor(private o: SyncOptions) {
    this.kv = o.kv ?? browserKV();
    this.key = `pokermans-sync:${o.playerId}`;
  }

  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private set(status: SyncStatus, err: string | null = null) { this.status = status; this.lastError = err; for (const f of this.listeners) f(); }

  get state(): SyncState {
    try { const v = JSON.parse(this.kv.get(this.key) ?? ''); if (Number.isInteger(v.rev)) return v; } catch { /* none */ }
    return { rev: 0, hash: null };
  }
  private saveState(s: SyncState) { this.kv.set(this.key, JSON.stringify(s)); }
  forget() { this.kv.remove(this.key); }

  /** Serialise all sync work: never two uploads at once. */
  private queue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private async localSave(): Promise<{ backup: BackupFile; text: string; hash: string }> {
    const backup = await exportBackup(this.o.db, { includeSourceFiles: false });
    const hash = await sha256Hex(JSON.stringify(backup.stores));
    return { backup, text: JSON.stringify(backup), hash };
  }

  /** Download the server copy if it is newer. Returns true if local data changed. */
  pull(): Promise<boolean> { return this.queue(() => this.doPull()); }
  /** Upload local changes (if any), handling conflicts. */
  push(): Promise<void> { return this.queue(() => this.doPush()); }
  /** Pull, apply admin gifts, push. Returns true if local data changed. */
  syncAll(): Promise<boolean> {
    return this.queue(async () => {
      const changed = await this.doPull();
      const gifts = await this.applyGifts();
      await this.doPush();
      await this.confirmGifts(gifts);
      return changed || gifts.length > 0;
    });
  }

  private async doPull(): Promise<boolean> {
    try {
      this.set('saving');
      const res = await call(this.o.api, 'GET', '/api/save');
      const wiped = res.status === 404 || res.ok ? await this.catchUpReset(res) : false;
      if (res.status === 404) { this.set('saved'); return wiped; }
      if (!res.ok) throw new ApiError(res.status, `Could not load your save (${res.status}).`);
      const rev = Number(res.headers.get('x-pm-rev'));
      const st = this.state;
      const changed = (rev !== st.rev ? await this.adopt(rev, new Uint8Array(await res.arrayBuffer())) : false) || wiped;
      await this.downloadMissingFiles();
      this.set('saved');
      return changed;
    } catch (e) { this.fail(e); throw e; }
  }

  /** Make the server copy (rev) the local data, keeping anything new made on this device. */
  private async adopt(rev: number, bytes: Uint8Array): Promise<boolean> {
    const st = this.state;
    const local = await this.localSave();
    const dirty = st.hash !== null ? local.hash !== st.hash : await this.hasLocalData();
    const server = planRestore(JSON.parse(await gunzip(bytes)));
    if (!server.ok) throw new Error(`The saved game on the server could not be read: ${server.errors[0]}`);
    await applyRestore(this.o.db, server, 'replace', { preserve: ['blobs'] });
    // The synced baseline is exactly the server copy as it now sits locally.
    this.saveState({ rev, hash: (await this.localSave()).hash, epoch: st.epoch });
    if (dirty) {
      // Add back what this device made (new records only; ledger de-duplicated by key).
      // If that changes anything, the next push uploads it on top of `rev`.
      const mine = planRestore(local.backup);
      if (mine.ok) await applyRestore(this.o.db, mine, 'merge');
    }
    return true;
  }

  /**
   * The person who runs PokerMans reset this player's progress: clear the game on
   * this device (keeping display settings and installed card sets) so the old copy
   * is never uploaded again, then start from the server's fresh state.
   */
  private async catchUpReset(res: Response): Promise<boolean> {
    const epoch = Number(res.headers.get('x-pm-epoch') ?? 'NaN');
    if (!Number.isInteger(epoch)) return false;
    const st = this.state;
    if ((st.epoch ?? 0) === epoch) return false;
    const db = this.o.db;
    const keep = new Set(['settings', 'catalogExt']);
    for (const name of Array.from(db.objectStoreNames)) if (!keep.has(name)) await db.clear(name as never);
    await repo.saveSettings(db, { firstUploadAt: undefined, datesPromptDismissed: undefined, introDismissed: false, suggestionsDismissedOn: undefined });
    this.saveState({ rev: 0, hash: null, epoch });
    return true;
  }

  private async hasLocalData(): Promise<boolean> {
    const [ledger, attempts, questions] = await Promise.all([this.o.db.count('ledger'), this.o.db.count('attempts'), this.o.db.getAll('questions') as Promise<Question[]>]);
    return ledger + attempts > 0 || questions.some((q) => q.origin.kind !== 'demo');
  }

  private async doPush(retried = false): Promise<void> {
    try {
      const st = this.state;
      const local = await this.localSave();
      await this.uploadMissingFiles();
      if (st.hash === local.hash && st.rev > 0) { this.set('saved'); return; }
      this.set('saving');
      const summary = await summarise(this.o.db);
      const res = await call(this.o.api, 'PUT', '/api/save', {
        body: (await gzip(local.text)) as BodyInit,
        headers: { 'content-type': 'application/octet-stream', 'x-pm-base-rev': String(st.rev), 'x-pm-epoch': String(st.epoch ?? 0), 'x-pm-summary': b64urlJson(summary) },
      });
      if (res.status === 409 && !retried) {
        // Another device saved first (take theirs, keep ours on top), or progress was reset (clear first). Then try again.
        const r = await call(this.o.api, 'GET', '/api/save');
        const wiped = r.status === 404 || r.ok ? await this.catchUpReset(r) : false;
        if (r.ok) await this.adopt(Number(r.headers.get('x-pm-rev')), new Uint8Array(await r.arrayBuffer()));
        if (wiped) this.resetSeen = true;
        return this.doPush(true);
      }
      if (!res.ok) {
        let msg = `Could not save (${res.status}).`;
        try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch { /* ignore */ }
        throw new ApiError(res.status, msg);
      }
      const { rev } = (await res.json()) as { rev: number };
      this.saveState({ rev, hash: local.hash, epoch: st.epoch });
      this.lastSavedAt = new Date().toISOString();
      await this.deleteRemovedFiles();
      this.set('saved');
    } catch (e) { this.fail(e); throw e; }
  }

  private fail(e: unknown) {
    const msg = e instanceof Error ? e.message : 'Sync failed.';
    this.set(e instanceof ApiError && e.status === 0 ? 'offline' : 'error', msg);
  }

  // ---------- files ----------
  private async serverFiles(): Promise<Set<string>> {
    const r = await callJson<{ files: { id: string }[] }>(this.o.api, 'GET', '/api/files');
    return new Set(r.files.map((f) => f.id));
  }
  private async localFileIds(): Promise<string[]> { return (await this.o.db.getAllKeys('blobs')) as string[]; }
  /** Files the study data still points at (original uploads and page images). */
  private async referencedFileIds(): Promise<Set<string>> {
    const [sources, pages] = await Promise.all([
      this.o.db.getAll('sources') as Promise<{ originalBlobIds?: string[] }[]>,
      this.o.db.getAll('pages') as Promise<{ imageBlobId?: string }[]>,
    ]);
    const ids = new Set<string>();
    for (const s of sources) for (const b of s.originalBlobIds ?? []) ids.add(b);
    for (const p of pages) if (p.imageBlobId) ids.add(p.imageBlobId);
    return ids;
  }

  private async uploadMissingFiles() {
    const local = await this.localFileIds();
    if (!local.length) return;
    const server = await this.serverFiles();
    for (const id of local) {
      if (server.has(id)) continue;
      const rec = await this.o.db.get('blobs', id);
      if (!rec) continue;
      const body = await gzip(JSON.stringify(await encode(rec)));
      const res = await call(this.o.api, 'PUT', `/api/files/${encodeURIComponent(id)}`, { body: body as BodyInit, headers: { 'content-type': 'application/octet-stream' } });
      if (!res.ok) throw new ApiError(res.status, res.status === 413 ? 'A study file is too large to save online.' : `Could not upload a study file (${res.status}).`);
    }
  }
  private async downloadMissingFiles() {
    const server = await this.serverFiles();
    if (!server.size) return;
    const local = new Set(await this.localFileIds());
    const wanted = await this.referencedFileIds();
    for (const id of server) {
      if (local.has(id) || !wanted.has(id)) continue;
      const res = await call(this.o.api, 'GET', `/api/files/${encodeURIComponent(id)}`);
      if (!res.ok) continue;
      const rec = decode(JSON.parse(await gunzip(new Uint8Array(await res.arrayBuffer())))) as { id: string };
      if (rec?.id === id) await this.o.db.put('blobs', rec);
    }
  }
  /** After a successful save, the server keeps only files this save still uses. */
  private async deleteRemovedFiles() {
    const server = await this.serverFiles();
    if (!server.size) return;
    const keep = new Set([...(await this.localFileIds()), ...(await this.referencedFileIds())]);
    for (const id of server) if (!keep.has(id)) await call(this.o.api, 'DELETE', `/api/files/${encodeURIComponent(id)}`);
  }

  // ---------- gifts ----------
  private async applyGifts(): Promise<string[]> {
    if (!this.o.getCatalog) return [];
    let gifts: repo.AdminGift[] = [];
    try { gifts = (await callJson<{ grants: repo.AdminGift[] }>(this.o.api, 'GET', '/api/grants')).grants; } catch { return []; }
    const done: string[] = [];
    if (!gifts.length) return done;
    const settings = await repo.getSettings(this.o.db);
    const rand = this.o.rand ?? Math.random;
    for (const g of gifts) {
      try {
        await repo.applyAdminGift(this.o.db, this.o.getCatalog(), g, settings.demoMode ? 'demo' : 'production', rand);
        done.push(g.id);
      } catch { /* e.g. no cards available yet in this mode: leave it pending */ }
    }
    return done;
  }
  private async confirmGifts(ids: string[]) {
    for (const id of ids) await call(this.o.api, 'POST', `/api/grants/${encodeURIComponent(id)}/applied`);
  }
}
