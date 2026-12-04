import { DB_VERSION, STORES, STORE_NAMES, type DB, type StoreName } from './db';
import { isSafeAssetPath } from '../../domain/catalog/manifest';

export const BACKUP_FORMAT = 'pokermans-backup';
export const BACKUP_VERSION = 1;
const MAX_RECORDS_PER_STORE = 200_000;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  backupVersion: number;
  dbVersion: number;
  exportedAt: string;
  includesSourceFiles: boolean;
  stores: Partial<Record<StoreName, unknown[]>>;
}

interface EncodedBlob { __blob: true; type: string; base64: string }

async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function encode(v: unknown): Promise<unknown> {
  if (typeof Blob !== 'undefined' && v instanceof Blob) return { __blob: true, type: v.type, base64: await blobToBase64(v) } satisfies EncodedBlob;
  if (Array.isArray(v)) return Promise.all(v.map(encode));
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = await encode(x);
    return o;
  }
  return v;
}
export function decode(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (o.__blob === true && typeof o.base64 === 'string') return base64ToBlob(o.base64, typeof o.type === 'string' ? o.type : 'application/octet-stream');
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) out[k] = decode(x);
    return out;
  }
  return v;
}

/** Exports everything: study sources (including original files), questions, attempts, review state, ledger, packs, ownership, settings. */
export async function exportBackup(db: DB, opts: { includeSourceFiles?: boolean } = {}): Promise<BackupFile> {
  const include = opts.includeSourceFiles ?? true;
  const stores: BackupFile['stores'] = {};
  for (const name of STORE_NAMES) {
    if (name === 'blobs' && !include) continue;
    stores[name] = (await encode(await db.getAll(name))) as unknown[];
  }
  return { format: BACKUP_FORMAT, backupVersion: BACKUP_VERSION, dbVersion: DB_VERSION, exportedAt: new Date().toISOString(), includesSourceFiles: include, stores };
}

/** Backup migrations: each step upgrades from version n to n+1. Never edit old steps. */
export const BACKUP_MIGRATIONS: Record<number, (b: any) => any> = {
  // v0 was a prototype format: { version: 0, data: {...stores}, ledger: [...] } with ledger entries lacking rulesVersion.
  0: (b) => ({
    format: BACKUP_FORMAT, backupVersion: 1, dbVersion: 1, exportedAt: b.exportedAt ?? new Date(0).toISOString(), includesSourceFiles: false,
    stores: { ...(b.data ?? {}), ledger: (b.ledger ?? []).map((e: any) => ({ rulesVersion: 'rewards-0', ...e })) },
  }),
};

export function migrateBackup(raw: any): any {
  let b = raw;
  let v = typeof b?.backupVersion === 'number' ? b.backupVersion : typeof b?.version === 'number' ? b.version : NaN;
  if (b && b.version === 0 && b.backupVersion === undefined) v = 0;
  if (!Number.isInteger(v)) throw new Error('Not a PokerMans backup (missing version).');
  if (v > BACKUP_VERSION) throw new Error(`This backup is from a newer version (v${v}). Update the app first.`);
  while (v < BACKUP_VERSION) {
    const step = BACKUP_MIGRATIONS[v];
    if (!step) throw new Error(`No migration from backup v${v}.`);
    b = step(b);
    v = b.backupVersion;
  }
  return b;
}

export interface RestorePlan {
  ok: boolean;
  errors: string[];
  warnings: string[];
  counts: Partial<Record<StoreName, number>>;
  backup?: BackupFile;
}

/** Validation + dry run. Nothing is written. */
export function planRestore(raw: unknown): RestorePlan {
  const errors: string[] = [];
  const warnings: string[] = [];
  let b: BackupFile;
  try { b = migrateBackup(raw); } catch (e) { return { ok: false, errors: [(e as Error).message], warnings, counts: {} }; }
  if (b.format !== BACKUP_FORMAT) errors.push('Wrong file format.');
  if (!b.stores || typeof b.stores !== 'object') return { ok: false, errors: [...errors, 'Backup has no data.'], warnings, counts: {} };
  const counts: RestorePlan['counts'] = {};
  for (const [name, recs] of Object.entries(b.stores)) {
    if (!(name in STORES)) { warnings.push(`Ignoring unknown section "${name}".`); continue; }
    if (!Array.isArray(recs)) { errors.push(`Section ${name} is not a list.`); continue; }
    if (recs.length > MAX_RECORDS_PER_STORE) { errors.push(`Section ${name} is too large.`); continue; }
    const keyPath = STORES[name as StoreName].keyPath as string;
    const seen = new Set<string>();
    for (const r of recs as Record<string, unknown>[]) {
      if (!r || typeof r !== 'object') { errors.push(`Section ${name} contains a non-record.`); break; }
      const k = r[keyPath];
      if (typeof k !== 'string' || !k) { errors.push(`Section ${name} has a record without ${keyPath}.`); break; }
      if (seen.has(k)) { errors.push(`Section ${name} has duplicate id ${k}.`); break; }
      seen.add(k);
    }
    if (name === 'ledger') {
      const keys = new Set<string>();
      let bal = 0;
      for (const e of recs as { key?: unknown; delta?: unknown }[]) {
        if (typeof e.key !== 'string' || typeof e.delta !== 'number' || !Number.isFinite(e.delta)) { errors.push('Ledger entry malformed.'); break; }
        if (keys.has(e.key)) { errors.push(`Duplicate ledger transaction ${e.key}.`); break; }
        keys.add(e.key);
        bal += e.delta;
      }
      if (bal < 0) errors.push('Ledger balance would be negative.');
    }
    if (name === 'catalogExt') {
      for (const bundle of recs as { assets?: { path?: string }[] }[]) {
        for (const a of bundle.assets ?? []) if (!isSafeAssetPath(String(a.path ?? ''))) errors.push(`Unsafe asset path in catalog bundle: ${String(a.path)}`);
      }
    }
    counts[name as StoreName] = recs.length;
  }
  if (!b.includesSourceFiles) warnings.push('This backup does not include original source files (photos/PDFs).');
  return { ok: errors.length === 0, errors, warnings, counts, backup: errors.length ? undefined : b };
}

/**
 * Applies a validated plan in ONE transaction: if anything fails, nothing changes.
 * replace = clear every store first; merge = add records whose id is new (ledger
 * entries skipped by idempotency key, so transactions are never duplicated).
 */
export async function applyRestore(db: DB, plan: RestorePlan, mode: 'replace' | 'merge', opts: { preserve?: StoreName[] } = {}): Promise<{ written: number; skipped: number }> {
  if (!plan.ok || !plan.backup) throw new Error('Backup failed validation; nothing was changed.');
  const names = STORE_NAMES.filter((n) => plan.backup!.stores[n]);
  const tx = db.transaction(mode === 'replace' ? STORE_NAMES : names, 'readwrite');
  let written = 0, skipped = 0;
  try {
    // preserve: stores left untouched by a replace (e.g. 'blobs' when the save carries no source files).
    if (mode === 'replace') for (const n of STORE_NAMES) if (!opts.preserve?.includes(n)) await tx.objectStore(n).clear();
    for (const n of names) {
      const store = tx.objectStore(n);
      for (const rec of plan.backup.stores[n] as Record<string, unknown>[]) {
        const r = decode(rec) as Record<string, unknown>;
        if (mode === 'merge') {
          const keyPath = STORES[n].keyPath as string;
          if (await store.get(r[keyPath] as string)) { skipped++; continue; }
          if (n === 'ledger' && (await store.index('key').get(r.key as string))) { skipped++; continue; }
        }
        await store.put(r);
        written++;
      }
    }
    await tx.done;
  } catch (e) {
    tx.done.catch(() => {});
    try { tx.abort(); } catch { /* already aborted */ }
    throw new Error(`Restore failed and was rolled back: ${(e as Error).message}`);
  }
  return { written, skipped };
}
