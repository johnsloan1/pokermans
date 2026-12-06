import 'fake-indexeddb/auto';
import { catalogWithUnfinishedCard } from './helpers/catalog';
import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { callJson, call, detectServer, gzip, gunzip } from '../src/adapters/sync/api';
import { SyncEngine, memoryKV } from '../src/adapters/sync/sync';
import { openPokerDb, type DB } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle } from '../src/domain/catalog/shipped';
import { isCollectible, mulberry32 } from '../src/domain/economy/packs';
import { LIMITS } from '../worker/index';

const catalog = buildCatalog([baseBundle()]).catalog;
let dbn = 0;
const newDb = async () => { const db = await openPokerDb(`srv${++dbn}`); await repo.seedDemo(db); return db; };

async function adminWithPlayer(env = testEnv(), name = 'Maya', pin = '2468') {
  const admin = client(env, '198.51.100.1');
  await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
  const { player } = await callJson<{ player: { id: string } }>(admin, 'POST', '/api/admin/players', { json: { name, pin } });
  return { env, admin, playerId: player.id };
}
async function signedIn(env: ReturnType<typeof testEnv>, name = 'Maya', pin = '2468', ip?: string) {
  const c = client(env, ip);
  await callJson(c, 'POST', '/api/login', { json: { name, pin } });
  return c;
}
/** Earn RP through real study on demo questions. */
async function study(db: DB, when: Date, ids = ['demo-q-02', 'demo-q-03', 'demo-q-04', 'demo-q-05', 'demo-q-06']) {
  const s = await repo.createSession(db, { activity: 'quiz', selection: { kind: 'custom', questionIds: ids }, length: ids.length, feedback: 'immediate', questionIds: ids }, when);
  for (const id of ids) await repo.recordAttempt(db, { sessionId: s.id, questionId: id, response: 'x', result: 'correct', gradingOrigin: 'deterministic', assisted: false }, when);
  await repo.endSession(db, s.id, when);
}

describe('server: accounts', () => {
  it('reports itself and nobody is signed in at first', async () => {
    const env = testEnv();
    expect(await detectServer(client(env))).toEqual({ kind: 'server', player: null });
  });

  it('admin password: wrong is refused, right works, repeated failures lock out', async () => {
    const env = testEnv();
    const c = client(env, '192.0.2.50');
    await expect(callJson(c, 'POST', '/api/admin/login', { json: { password: 'nope' } })).rejects.toMatchObject({ status: 401 });
    expect((await callJson<{ admin: boolean }>(c, 'GET', '/api/admin/me')).admin).toBe(false);
    await expect(callJson(c, 'GET', '/api/admin/players')).rejects.toMatchObject({ status: 401 });
    await callJson(c, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
    expect((await callJson<{ admin: boolean }>(c, 'GET', '/api/admin/me')).admin).toBe(true);
    const other = client(env, '192.0.2.99');
    for (let i = 0; i < LIMITS.adminFailuresPerWindow; i++) await expect(callJson(other, 'POST', '/api/admin/login', { json: { password: 'x' } })).rejects.toMatchObject({ status: 401 });
    await expect(callJson(other, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } })).rejects.toMatchObject({ status: 429 });
  });

  it('refuses state changes without the app header (cross-site requests)', async () => {
    const env = testEnv();
    const c = client(env);
    const res = await c.fetch('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: 'correct horse battery' }) });
    expect(res.status).toBe(403);
  });

  it('players: created by the admin, names unique (case-insensitive), PIN rules', async () => {
    const { admin } = await adminWithPlayer();
    await expect(callJson(admin, 'POST', '/api/admin/players', { json: { name: 'maya', pin: '1111' } })).rejects.toMatchObject({ status: 409 });
    await expect(callJson(admin, 'POST', '/api/admin/players', { json: { name: 'Leo', pin: '12' } })).rejects.toMatchObject({ status: 400 });
    await expect(callJson(admin, 'POST', '/api/admin/players', { json: { name: '<script>', pin: '1234' } })).rejects.toMatchObject({ status: 400 });
    await callJson(admin, 'POST', '/api/admin/players', { json: { name: "Zoë O'Neil", pin: '12345678' } });
    const list = await callJson<{ players: { name: string }[] }>(admin, 'GET', '/api/admin/players');
    expect(list.players.map((p) => p.name)).toEqual(['Maya', "Zoë O'Neil"]);
  });

  it('player sign-in: name is case-insensitive, wrong PIN refused, 5 wrong PINs lock for a while', async () => {
    const { env } = await adminWithPlayer();
    const c = await signedIn(env, '  MAYA ', '2468');
    expect((await detectServer(c))).toMatchObject({ kind: 'server', player: { name: 'Maya' } });
    const bad = client(env, '203.0.113.200');
    await expect(callJson(bad, 'POST', '/api/login', { json: { name: 'Nobody', pin: '2468' } })).rejects.toMatchObject({ status: 401 });
    for (let i = 0; i < LIMITS.pinFailuresBeforeLock; i++) await expect(callJson(bad, 'POST', '/api/login', { json: { name: 'Maya', pin: '0000' } })).rejects.toMatchObject({ status: 401 });
    await expect(callJson(bad, 'POST', '/api/login', { json: { name: 'Maya', pin: '2468' } })).rejects.toMatchObject({ status: 429 });
  });

  it('admin PIN reset unlocks the player and signs out their devices', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    const c = await signedIn(env);
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/pin`, { json: { pin: '9999' } });
    expect(await detectServer(c)).toEqual({ kind: 'server', player: null });
    await expect(signedIn(env, 'Maya', '2468')).rejects.toMatchObject({ status: 401 });
    await signedIn(env, 'Maya', '9999');
  });

  it('sign-out ends the session', async () => {
    const { env } = await adminWithPlayer();
    const c = await signedIn(env);
    await callJson(c, 'POST', '/api/logout');
    await expect(callJson(c, 'GET', '/api/files')).rejects.toMatchObject({ status: 401 });
  });

  it('refuses to run without the PIN pepper secret', async () => {
    const env = testEnv({ PIN_PEPPER: undefined });
    await expect(callJson(client(env), 'POST', '/api/login', { json: { name: 'Maya', pin: '1234' } })).rejects.toMatchObject({ status: 503 });
  });
});

describe('server: saves', () => {
  it('stores a save, refuses a stale base revision, and splits large saves into chunks', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    const c = await signedIn(env);
    const big = new Uint8Array(2_500_000).map((_, i) => i % 251);
    const put = (base: number, body: Uint8Array) => call(c, 'PUT', '/api/save', { body: body as BodyInit, headers: { 'x-pm-base-rev': String(base) } });
    expect((await put(0, big)).status).toBe(200);
    expect((await put(0, new Uint8Array([1]))).status).toBe(409);
    const got = await call(c, 'GET', '/api/save');
    expect(got.headers.get('x-pm-rev')).toBe('1');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(big);
    expect((await put(1, new Uint8Array([7, 7]))).status).toBe(200);
    const adminCopy = await call(admin, 'GET', `/api/admin/players/${playerId}/save`);
    expect(new Uint8Array(await adminCopy.arrayBuffer())).toEqual(new Uint8Array([7, 7]));
    // other players cannot read it
    await callJson(admin, 'POST', '/api/admin/players', { json: { name: 'Leo', pin: '1357' } });
    const leo = await signedIn(env, 'Leo', '1357');
    expect((await call(leo, 'GET', '/api/save')).status).toBe(404);
  });

  it('feedback and reports reach the admin inbox, and can be marked done or deleted', async () => {
    const { env, admin } = await adminWithPlayer();
    const c = await signedIn(env);
    await expect(callJson(client(env), 'POST', '/api/inbox', { json: { kind: 'feedback', message: 'hi' } })).rejects.toMatchObject({ status: 401 });
    await expect(callJson(c, 'POST', '/api/inbox', { json: { kind: 'feedback', message: '   ' } })).rejects.toMatchObject({ status: 400 });
    await expect(callJson(c, 'POST', '/api/inbox', { json: { kind: 'other', message: 'x' } })).rejects.toMatchObject({ status: 400 });
    await expect(callJson(c, 'GET', '/api/admin/inbox')).rejects.toMatchObject({ status: 401 });
    await callJson(c, 'POST', '/api/inbox', { json: { kind: 'feedback', message: 'More dragons please' } });
    await callJson(c, 'POST', '/api/inbox', { json: { kind: 'report', message: 'The answer is wrong', context: { why: 'Claude couldn’t look at it', question: { prompt: 'Q?', answer: 'A', mode: 'short', origin: 'Claude' } } } });
    let { items } = await callJson<{ items: { id: string; kind: string; message: string; playerName: string; doneAt: string | null; context: { why?: string } | null }[] }>(admin, 'GET', '/api/admin/inbox');
    expect(items.map((i) => i.kind).sort()).toEqual(['feedback', 'report']);
    expect(items.find((i) => i.kind === 'feedback')).toMatchObject({ message: 'More dragons please', playerName: 'Maya', doneAt: null, context: null });
    expect(items.find((i) => i.kind === 'report')!.context!.why).toMatch(/couldn’t/);
    await callJson(admin, 'POST', `/api/admin/inbox/${items[0].id}`, { json: { done: true } });
    await callJson(admin, 'DELETE', `/api/admin/inbox/${items[1].id}`);
    ({ items } = await callJson<{ items: typeof items }>(admin, 'GET', '/api/admin/inbox'));
    expect(items).toHaveLength(1);
    expect(items[0].doneAt).not.toBeNull();
  });

  it('limits how much one player can send', async () => {
    const { env } = await adminWithPlayer();
    const c = await signedIn(env);
    await expect(callJson(c, 'POST', '/api/inbox', { json: { kind: 'report', message: 'x', context: { blob: 'y'.repeat(LIMITS.inboxContextChars) } } })).rejects.toMatchObject({ status: 413 });
    for (let i = 0; i < LIMITS.inboxPerPlayerPerDay; i++) await callJson(c, 'POST', '/api/inbox', { json: { kind: 'feedback', message: `idea ${i}` } });
    await expect(callJson(c, 'POST', '/api/inbox', { json: { kind: 'feedback', message: 'one more' } })).rejects.toMatchObject({ status: 429 });
    const long = 'z'.repeat(LIMITS.inboxMessageChars + 50);
    const env2 = (await adminWithPlayer()).env;
    await callJson(await signedIn(env2), 'POST', '/api/inbox', { json: { kind: 'feedback', message: long } });
    expect(((await env2.DB.prepare('SELECT message FROM inbox').first<{ message: string }>())!.message)).toHaveLength(LIMITS.inboxMessageChars);
  });

  it('deleting a player removes their saves, files and sign-ins', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    const c = await signedIn(env);
    await call(c, 'PUT', '/api/save', { body: new Uint8Array([1]) as BodyInit, headers: { 'x-pm-base-rev': '0' } });
    await call(c, 'PUT', '/api/files/blob-1', { body: new Uint8Array([1, 2]) as BodyInit });
    await callJson(c, 'POST', '/api/inbox', { json: { kind: 'feedback', message: 'bye' } });
    await callJson(admin, 'DELETE', `/api/admin/players/${playerId}`);
    expect(await detectServer(c)).toEqual({ kind: 'server', player: null });
    for (const t of ['saves', 'save_chunks', 'files', 'file_chunks', 'inbox', 'auth_sessions WHERE kind = \'player\'']) {
      expect(((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n)).toBe(0);
    }
  });
});

describe('sync between devices', () => {
  it('a save made on one device appears on another', async () => {
    const { env } = await adminWithPlayer();
    const a = await newDb(); const b = await newDb();
    const ea = new SyncEngine({ api: await signedIn(env), db: a, playerId: 'p', kv: memoryKV() });
    const eb = new SyncEngine({ api: await signedIn(env), db: b, playerId: 'p', kv: memoryKV() });
    await study(a, new Date('2026-03-01T10:00:00Z'));
    await ea.syncAll();
    expect(ea.state.rev).toBe(1);
    expect(await eb.syncAll()).toBe(true);
    expect((await repo.balance(b)).balance).toBe((await repo.balance(a)).balance);
    expect((await repo.balance(b)).balance).toBeGreaterThan(0);
    // Nothing changed: a second sync uploads nothing.
    await eb.syncAll();
    expect(eb.state.rev).toBe(1);
  });

  it('both devices change at once: nothing is lost and no reward is counted twice', async () => {
    const { env } = await adminWithPlayer();
    const a = await newDb(); const b = await newDb();
    const ea = new SyncEngine({ api: await signedIn(env), db: a, playerId: 'p', kv: memoryKV() });
    const eb = new SyncEngine({ api: await signedIn(env), db: b, playerId: 'p', kv: memoryKV() });
    await ea.syncAll(); await eb.syncAll();
    await study(a, new Date('2026-03-01T10:00:00Z'), ['demo-q-02', 'demo-q-03', 'demo-q-04', 'demo-q-05', 'demo-q-06']);
    await study(b, new Date('2026-03-01T11:00:00Z'), ['demo-q-08', 'demo-q-09', 'demo-q-10', 'demo-q-13', 'demo-q-02']);
    await ea.push();
    await eb.push(); // conflict -> takes A's, adds B's, uploads
    await ea.syncAll();
    const la = (await repo.ledgerEntries(a)).map((e) => e.key).sort();
    const lb = (await repo.ledgerEntries(b)).map((e) => e.key).sort();
    expect(la).toEqual(lb);
    expect(new Set(la).size).toBe(la.length);
    expect(await a.count('attempts')).toBe(10);
  });

  it('study files go up once and come down on the other device; deleted ones are removed', async () => {
    const { env } = await adminWithPlayer();
    const a = await newDb(); const b = await newDb();
    const ca = await signedIn(env);
    const ea = new SyncEngine({ api: ca, db: a, playerId: 'p', kv: memoryKV() });
    const eb = new SyncEngine({ api: await signedIn(env), db: b, playerId: 'p', kv: memoryKV() });
    await a.put('blobs', { id: 'blob-x', blob: new Blob([new Uint8Array([9, 8, 7])], { type: 'image/png' }), kind: 'original', name: 'page.png' });
    await a.put('sources', { id: 'src-x', unitId: 'u', checksum: 'c', originalBlobIds: ['blob-x'] });
    await ea.syncAll();
    await eb.syncAll();
    const got = (await b.get('blobs', 'blob-x')) as { blob: Blob; name: string };
    expect(got.name).toBe('page.png');
    expect(new Uint8Array(await got.blob.arrayBuffer())).toEqual(new Uint8Array([9, 8, 7]));
    await a.delete('blobs', 'blob-x');
    await a.delete('sources', 'src-x');
    await study(a, new Date('2026-03-02T10:00:00Z'));
    await ea.syncAll();
    expect((await callJson<{ files: unknown[] }>(ca, 'GET', '/api/files')).files).toEqual([]);
  });

  it('admin gifts (RP and packs) arrive once, even if sync runs again', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    const db = await newDb();
    const eng = new SyncEngine({ api: await signedIn(env), db, playerId: 'p', kv: memoryKV(), getCatalog: () => catalog, rand: mulberry32(3) });
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 50, note: 'Great week' } });
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'pack', amount: 2, packDefId: 'FM-BOOSTER-3' } });
    await expect(callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 0 } })).rejects.toMatchObject({ status: 400 });
    expect(await eng.syncAll()).toBe(true);
    await eng.syncAll();
    expect((await repo.balance(db)).balance).toBe(50);
    const packs = (await db.getAll('packs')) as repo.PackInstance[];
    expect(packs).toHaveLength(2);
    expect(packs.every((p) => p.cost === 0 && p.mode === 'production')).toBe(true); // demo mode is off by default now that real cards exist
    const g = await callJson<{ grants: { appliedAt: string | null }[] }>(admin, 'GET', `/api/admin/players/${playerId}/grants`);
    expect(g.grants.every((x) => x.appliedAt)).toBe(true);
    const list = await callJson<{ players: { summary: { balance: number; unopenedPacks: number } }[] }>(admin, 'GET', '/api/admin/players');
    expect(list.players[0].summary).toMatchObject({ balance: 50, unopenedPacks: 2 });
  });

  it('admin can gift single cards: each copy is a one-card gift pack; an unreleased card waits', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    const db = await newDb();
    const cat = catalogWithUnfinishedCard('FM-056');
    const eng = new SyncEngine({ api: await signedIn(env), db, playerId: 'p', kv: memoryKV(), getCatalog: () => cat, rand: mulberry32(3) });
    const released = [...cat.cards.values()].find((c) => c.availability !== 'planned' && isCollectible(c, 'production'))!;
    const planned = [...cat.cards.values()].find((c) => c.availability === 'planned')!;
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'card', amount: 2, cardId: released.cardId, note: 'Nice' } });
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'card', amount: 1, cardId: planned.cardId } });
    await expect(callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'card', amount: 1 } })).rejects.toMatchObject({ status: 400 });
    await expect(callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'card', amount: 11, cardId: released.cardId } })).rejects.toMatchObject({ status: 400 });
    await eng.syncAll();
    await eng.syncAll();
    const packs = (await db.getAll('packs')) as repo.PackInstance[];
    expect(packs).toHaveLength(2);
    expect(packs.every((p) => p.cost === 0 && p.status === 'unopened' && p.cardIds.length === 1 && p.cardIds[0] === released.cardId)).toBe(true);
    expect(await db.getAll('ownership')).toHaveLength(0); // still a surprise until opened
    await repo.revealCards(db, packs[0].id, 'all');
    expect(((await db.getAll('ownership')) as repo.Ownership[])[0]).toMatchObject({ cardId: released.cardId, quantity: 1 });
    const g = await callJson<{ grants: { cardId: string | null; appliedAt: string | null }[] }>(admin, 'GET', `/api/admin/players/${playerId}/grants`);
    expect(g.grants.find((x) => x.cardId === released.cardId)?.appliedAt).toBeTruthy();
    expect(g.grants.find((x) => x.cardId === planned.cardId)?.appliedAt).toBeNull(); // waits until released (or demo mode)
  });

  it('gzip helpers round-trip', async () => {
    expect(await gunzip(await gzip('héllo ✓'))).toBe('héllo ✓');
  });

  it('a static host (no API) is detected as local-only', async () => {
    const api = { base: '', fetch: async () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) };
    expect(await detectServer(api)).toEqual({ kind: 'local' });
    const down = { base: '', fetch: async () => { throw new TypeError('network'); } };
    expect(await detectServer(down)).toEqual({ kind: 'offline' });
  });
});

describe('server: study material from the admin', () => {
  it('waits until every file is uploaded, reaches only that player, and is deleted once it arrives', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    await callJson(admin, 'POST', '/api/admin/players', { json: { name: 'Sam', pin: '1357' } });
    const maya = await signedIn(env);
    const sam = await signedIn(env, 'Sam', '1357');
    await expect(callJson(admin, 'POST', `/api/admin/players/${playerId}/materials`, { json: { subject: '', files: [{ name: 'a.pdf' }] } })).rejects.toMatchObject({ status: 400 });
    await expect(callJson(maya, 'POST', `/api/admin/players/${playerId}/materials`, { json: { subject: 'Biology', files: [{ name: 'a.pdf' }] } })).rejects.toMatchObject({ status: 401 });
    const { id } = await callJson<{ id: string }>(admin, 'POST', `/api/admin/players/${playerId}/materials`, { json: { subject: 'Biology', unit: 'Cells', note: 'For Friday', files: [{ name: 'notes.txt', type: 'text/plain' }, { name: 'page.png', type: 'image/png' }] } });
    const r1 = await call(admin, 'PUT', `/api/admin/materials/${id}/files/0`, { body: new TextEncoder().encode('Cells are the basic unit of life.') });
    expect(r1.status).toBe(200);
    // One file still missing: nothing for the player yet.
    expect((await callJson<{ drops: unknown[] }>(maya, 'GET', '/api/materials')).drops).toHaveLength(0);
    await call(admin, 'PUT', `/api/admin/materials/${id}/files/1`, { body: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) });
    const { drops } = await callJson<{ drops: { id: string; subject: string; unit: string; note: string; files: { idx: number; name: string; type: string; size: number }[] }[] }>(maya, 'GET', '/api/materials');
    expect(drops).toHaveLength(1);
    expect(drops[0]).toMatchObject({ id, subject: 'Biology', unit: 'Cells', note: 'For Friday' });
    expect(drops[0].files.map((f) => [f.name, f.type, f.size])).toEqual([['notes.txt', 'text/plain', 33], ['page.png', 'image/png', 7]]);
    // Another player can't see or read it.
    expect((await callJson<{ drops: unknown[] }>(sam, 'GET', '/api/materials')).drops).toHaveLength(0);
    expect((await call(sam, 'GET', `/api/materials/${id}/files/0`)).status).toBe(404);
    const bytes = new TextDecoder().decode(await (await call(maya, 'GET', `/api/materials/${id}/files/0`)).arrayBuffer());
    expect(bytes).toBe('Cells are the basic unit of life.');
    // Too late to add files once it's sent.
    expect((await call(admin, 'PUT', `/api/admin/materials/${id}/files/0`, { body: new Uint8Array([1]) })).status).toBe(409);
    await callJson(maya, 'POST', `/api/materials/${id}/applied`);
    expect((await callJson<{ drops: unknown[] }>(maya, 'GET', '/api/materials')).drops).toHaveLength(0);
    expect((await call(maya, 'GET', `/api/materials/${id}/files/0`)).status).toBe(404);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM material_chunks WHERE drop_id = ?').bind(id).first<{ n: number }>();
    expect(left?.n).toBe(0);
    const list = await callJson<{ drops: { id: string; appliedAt: string | null }[] }>(admin, 'GET', `/api/admin/players/${playerId}/materials`);
    expect(list.drops[0].appliedAt).toBeTruthy();
    expect((await call(admin, 'DELETE', `/api/admin/materials/${id}`)).status).toBe(409);
  });

  it('lets the admin take back an upload that has not arrived, and deleting a player removes theirs', async () => {
    const { env, admin, playerId } = await adminWithPlayer();
    const { id } = await callJson<{ id: string }>(admin, 'POST', `/api/admin/players/${playerId}/materials`, { json: { subject: 'Math', files: [{ name: 'a.txt' }] } });
    await call(admin, 'PUT', `/api/admin/materials/${id}/files/0`, { body: new TextEncoder().encode('2+2=4') });
    await callJson(admin, 'DELETE', `/api/admin/materials/${id}`);
    expect((await callJson<{ drops: unknown[] }>(await signedIn(env), 'GET', '/api/materials')).drops).toHaveLength(0);
    const { id: id2 } = await callJson<{ id: string }>(admin, 'POST', `/api/admin/players/${playerId}/materials`, { json: { subject: 'Math', files: [{ name: 'b.txt' }] } });
    await call(admin, 'PUT', `/api/admin/materials/${id2}/files/0`, { body: new TextEncoder().encode('3+3=6') });
    await callJson(admin, 'DELETE', `/api/admin/players/${playerId}`);
    for (const t of ['material_drops', 'material_files', 'material_chunks']) {
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>();
      expect(n?.n, t).toBe(0);
    }
  });
});
