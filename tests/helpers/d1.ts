import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { D1Database, D1PreparedStatement, D1Result, Env } from '../../worker/index';
import { handle } from '../../worker/index';
import type { Api } from '../../src/adapters/sync/api';

/** A tiny D1 look-alike over node:sqlite, with the real migrations applied. */
export function memoryD1(): D1Database {
  const db = new DatabaseSync(':memory:');
  const dir = join(import.meta.dirname, '..', '..', 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) db.exec(readFileSync(join(dir, f), 'utf8'));
  const norm = (v: unknown) => (v instanceof Uint8Array ? new Uint8Array(v) : v === undefined ? null : v);
  const stmt = (sql: string, args: unknown[] = []): D1PreparedStatement & { exec(): D1Result } => ({
    bind: (...v: unknown[]) => stmt(sql, v.map(norm)),
    first: async <T,>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => { const r = db.prepare(sql).run(...(args as never[])); return { results: [], meta: { changes: Number(r.changes) } }; },
    exec: () => { const r = db.prepare(sql).run(...(args as never[])); return { results: [], meta: { changes: Number(r.changes) } }; },
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try { const out = list.map((s) => (s as ReturnType<typeof stmt>).exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

export function testEnv(over: Partial<Env> = {}): Env {
  return { DB: memoryD1(), ADMIN_PASSWORD: 'correct horse battery', PIN_PEPPER: 'test-pepper-0123456789abcdef', INSECURE_COOKIES: '1', ...over };
}

/** A fetch that goes straight into the worker, with a per-client cookie jar (like one browser). */
export function client(env: Env, ip = '203.0.113.7'): Api & { cookies: Map<string, string> } {
  const cookies = new Map<string, string>();
  const f = async (input: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookies.size) headers.set('cookie', [...cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    headers.set('cf-connecting-ip', ip);
    const res = await handle(new Request(new URL(input, 'https://flashcards.test').toString(), { ...init, headers }), env);
    const set = res.headers.get('set-cookie');
    if (set) {
      const [pair] = set.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i); const v = pair.slice(i + 1);
      if (v && !/Max-Age=0/.test(set)) cookies.set(k, v); else cookies.delete(k);
    }
    return res;
  };
  return { base: '', fetch: f, cookies };
}
