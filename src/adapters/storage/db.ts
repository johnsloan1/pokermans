import { openDB, type IDBPDatabase } from 'idb';

export const DB_NAME = 'pokermans';
export const DB_VERSION = 1;

/**
 * Every object store, its key path and indexes. Adding a store or index means
 * bumping DB_VERSION and adding a migration step below (never edit an old step).
 */
export const STORES = {
  meta: { keyPath: 'key', indexes: [] },
  settings: { keyPath: 'id', indexes: [] },
  subjects: { keyPath: 'id', indexes: [] },
  units: { keyPath: 'id', indexes: [['subjectId', 'subjectId']] },
  concepts: { keyPath: 'id', indexes: [['unitId', 'unitId']] },
  questions: { keyPath: 'id', indexes: [['unitId', 'unitId'], ['status', 'status']] },
  sources: { keyPath: 'id', indexes: [['unitId', 'unitId'], ['checksum', 'checksum']] },
  pages: { keyPath: 'id', indexes: [['sourceId', 'sourceId']] },
  blobs: { keyPath: 'id', indexes: [] },
  jobs: { keyPath: 'id', indexes: [['idempotencyKey', 'idempotencyKey']] },
  sessions: { keyPath: 'id', indexes: [['status', 'status']] },
  attempts: { keyPath: 'id', indexes: [['sessionId', 'sessionId'], ['questionId', 'questionId']] },
  reviewStates: { keyPath: 'questionId', indexes: [] },
  ledger: { keyPath: 'id', indexes: [['key', 'key', { unique: true }]] },
  packs: { keyPath: 'id', indexes: [['requestId', 'requestId', { unique: true }]] },
  ownership: { keyPath: 'id', indexes: [['mode', 'mode']] },
  acquisitions: { keyPath: 'id', indexes: [['cardId', 'cardId']] },
  catalogExt: { keyPath: 'bundleId', indexes: [] },
} as const;

export type StoreName = keyof typeof STORES;
export const STORE_NAMES = Object.keys(STORES) as StoreName[];

// Loose typing on purpose: records are validated by domain code and backup validation.
export type DB = IDBPDatabase<unknown>;

export async function openPokerDb(name = DB_NAME): Promise<DB> {
  return openDB(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      // v0 -> v1: initial schema
      if (oldVersion < 1) {
        for (const [store, def] of Object.entries(STORES)) {
          const os = db.createObjectStore(store, { keyPath: def.keyPath });
          for (const [idxName, keyPath, opts] of def.indexes as unknown as [string, string, IDBIndexParameters?][]) {
            os.createIndex(idxName, keyPath, opts);
          }
        }
      }
      // Future: if (oldVersion < 2) { ... }
    },
    blocked() { /* another tab holds an old version open */ },
  }) as unknown as Promise<DB>;
}

export const uid = (prefix = ''): string => prefix + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
export const nowIso = (d: Date = new Date()) => d.toISOString();
