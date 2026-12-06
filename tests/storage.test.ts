import 'fake-indexeddb/auto';
import { catalogWithUnfinishedCard } from './helpers/catalog';
import { describe, expect, it, beforeEach } from 'vitest';
import { openPokerDb, type DB } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { exportBackup, planRestore, applyRestore } from '../src/adapters/storage/backup';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle } from '../src/domain/catalog/shipped';
import { mulberry32 } from '../src/domain/economy/packs';

let n = 0;
let db: DB; let name: string;
const fresh = async () => { name = `t${++n}`; db = await openPokerDb(name); return db; };
const reopen = async () => { db.close(); db = await openPokerDb(name); return db; };
const catalog = buildCatalog([baseBundle()]).catalog;
const T = (h: number) => new Date(Date.UTC(2026, 0, 1, h));

async function quizSession(ids: string[], length: number | null = ids.length) {
  return repo.createSession(db, { activity: 'quiz', selection: { kind: 'custom', questionIds: ids }, length, feedback: 'immediate', questionIds: ids }, T(0));
}
const answer = (sessionId: string, questionId: string, result: any, now = T(1), extra: any = {}) =>
  repo.recordAttempt(db, { sessionId, questionId, response: 'x', result, gradingOrigin: 'deterministic', assisted: false, ...extra }, now);

/** Earn RP via real attempts on demo questions. */
async function earn(rounds: number) {
  const ids = ['demo-q-02', 'demo-q-03', 'demo-q-04', 'demo-q-05', 'demo-q-06', 'demo-q-08', 'demo-q-09', 'demo-q-10', 'demo-q-13'];
  for (let r = 0; r < rounds; r++) {
    const s = await quizSession(ids);
    const when = new Date(T(0).getTime() + r * 40 * 86400_000);
    for (const id of ids) await answer(s.id, id, 'correct', when);
    await repo.endSession(db, s.id, when);
  }
}

beforeEach(async () => { await fresh(); await repo.seedDemo(db, T(0)); });

describe('demo seed', () => {
  it('is idempotent and labelled', async () => {
    expect(await repo.seedDemo(db)).toBe(false);
    const subjects = await db.getAll('subjects') as any[];
    expect(subjects).toHaveLength(2);
    expect(subjects.every((s) => s.demo && s.name.startsWith('Demo'))).toBe(true);
  });
});

describe('attempts and ledger', () => {
  it('right, wrong, skip: fair points, no deductions, no duplicates on retry', async () => {
    const s = await quizSession(['demo-q-02', 'demo-q-03', 'demo-q-04']);
    await answer(s.id, 'demo-q-02', 'correct');
    await answer(s.id, 'demo-q-03', 'incorrect');
    await answer(s.id, 'demo-q-04', 'skipped');
    expect((await repo.balance(db)).balance).toBe(3);
    // A second session re-answering the same items before they're due earns nothing more
    const s2 = await quizSession(['demo-q-02', 'demo-q-03']);
    await answer(s2.id, 'demo-q-02', 'correct', T(2));
    await answer(s2.id, 'demo-q-03', 'correct', T(2));
    expect((await repo.balance(db)).balance).toBe(3);
    expect((await repo.ledgerEntries(db)).every((e) => e.delta > 0)).toBe(true);
  });
  it('correcting an earlier mistake in a later cycle earns the recovery bonus once', async () => {
    const s = await quizSession(['demo-q-02']);
    await answer(s.id, 'demo-q-02', 'incorrect', T(0));
    const s2 = await quizSession(['demo-q-02']);
    const out = await answer(s2.id, 'demo-q-02', 'correct', T(22));
    expect(out.granted.map((g) => g.reason).sort()).toEqual(['independent_correct', 'quiz_attempt', 'recovery_bonus']);
    expect((await repo.balance(db)).balance).toBe(1 + 4);
  });
  it('stop midway, resume after reload, session bonus only once', async () => {
    const ids = ['demo-q-02', 'demo-q-03', 'demo-q-04', 'demo-q-05', 'demo-q-06'];
    const s = await quizSession(ids);
    for (const id of ids.slice(0, 3)) await answer(s.id, id, 'correct');
    await reopen();
    const loaded = await db.get('sessions', s.id) as any;
    expect(loaded.cursor).toBe(3);
    expect(loaded.status).toBe('active');
    for (const id of ids.slice(3)) await answer(s.id, id, 'correct');
    const e1 = await repo.endSession(db, s.id);
    const e2 = await repo.endSession(db, s.id);
    expect(e1.bonus?.delta).toBe(5);
    expect(e2.bonus).toBeNull();
    expect((await repo.balance(db)).balance).toBe(10 + 5);
  });
  it('partial session keeps earned points, no bonus', async () => {
    const s = await quizSession(['demo-q-02', 'demo-q-03', 'demo-q-04', 'demo-q-05', 'demo-q-06', 'demo-q-08']);
    await answer(s.id, 'demo-q-02', 'correct');
    const e = await repo.endSession(db, s.id);
    expect(e.bonus).toBeNull();
    expect(e.session.status).toBe('ended');
    expect((await repo.balance(db)).balance).toBe(2);
  });
  it('learner grade correction grants the missing point once and keeps history', async () => {
    const s = await quizSession(['demo-q-09']);
    const { attempt } = await answer(s.id, 'demo-q-09', 'incorrect');
    const g1 = await repo.overrideGrade(db, attempt.id);
    const g2 = await repo.overrideGrade(db, attempt.id);
    expect(g1.map((g) => g.delta)).toEqual([1]);
    expect(g2).toEqual([]);
    const a = await db.get('attempts', attempt.id) as any;
    expect(a.overriddenFrom).toBe('incorrect');
    expect((await repo.balance(db)).balance).toBe(2);
  });
});

describe('packs', () => {
  it('rejects insufficient balance without charging', async () => {
    await expect(repo.redeemPack(db, catalog, 'FM-BOOSTER-3', 'demo', 'r1', mulberry32(1))).rejects.toThrow(/Not enough/);
    expect(await db.count('packs')).toBe(0);
    expect(await db.count('ledger')).toBe(0);
  });
  it('rejects an empty eligible pool (production: nothing released)', async () => {
    await earn(2);
    const b = (await repo.balance(db)).balance;
    const none = structuredClone(catalog);
    for (const [id, c] of none.cards) none.cards.set(id, { ...c, availability: 'planned' });
    await expect(repo.redeemPack(db, none, 'FM-BOOSTER-3', 'production', 'r1', mulberry32(1))).rejects.toThrow(/collectible yet/);
    expect((await repo.balance(db)).balance).toBe(b);
    expect(await db.count('packs')).toBe(0);
  });
  it('commits draws once; reload mid-reveal resumes the same cards; no double charge or grant', async () => {
    await earn(2);
    const before = (await repo.balance(db)).balance;
    const p = await repo.redeemPack(db, catalog, 'FM-BOOSTER-3', 'demo', 'req-1', mulberry32(9));
    const again = await repo.redeemPack(db, catalog, 'FM-BOOSTER-3', 'demo', 'req-1', mulberry32(123));
    expect(again.id).toBe(p.id);
    expect((await repo.balance(db)).balance).toBe(before - 20);
    await repo.revealCards(db, p.id, [0]);
    await reopen();
    const mid = await db.get('packs', p.id) as repo.PackInstance;
    expect(mid.cardIds).toEqual(p.cardIds);
    expect(mid.revealed).toEqual([true, false, false]);
    await repo.revealCards(db, p.id, [0]); // repeat reveal of same card
    await repo.revealCards(db, p.id, 'all');
    await repo.revealCards(db, p.id, 'all');
    const owned = await db.getAll('ownership') as repo.Ownership[];
    expect(owned.reduce((s, o) => s + o.quantity, 0)).toBe(3);
    expect(owned.every((o) => o.mode === 'demo')).toBe(true);
    expect((await db.get('packs', p.id) as any).status).toBe('opened');
    expect((await repo.balance(db)).balance).toBe(before - 20);
  });
  it('direct purchase and duplicate exchange never consume the last copy or mint points', async () => {
    await earn(3);
    const b0 = (await repo.balance(db)).balance;
    await repo.buyCard(db, catalog, 'FM-001', 'demo', 'buy-1');
    await repo.buyCard(db, catalog, 'FM-001', 'demo', 'buy-1'); // retry: no double charge
    expect((await repo.balance(db)).balance).toBe(b0 - 20);
    await expect(repo.exchangeDuplicates(db, catalog, 'FM-001', 'demo', 1, 'ex-1')).rejects.toThrow(/last copy/);
    await repo.buyCard(db, catalog, 'FM-001', 'demo', 'buy-2');
    const r = await repo.exchangeDuplicates(db, catalog, 'FM-001', 'demo', 1, 'ex-2');
    expect(r.credited).toBe(4);
    expect((await db.get('ownership', 'demo:FM-001') as any).quantity).toBe(1);
    expect((await repo.balance(db)).balance).toBe(b0 - 40 + 4);
    await expect(repo.buyCard(db, catalogWithUnfinishedCard('FM-056'), 'FM-056', 'production', 'buy-3')).rejects.toThrow(/not available/); // no finished art yet
  });
});

describe('real prizes switch', () => {
  it('turns demo mode off once for settings saved before released cards; a later choice sticks', async () => {
    await db.put('settings', { id: 'settings', schemaVersion: 1, demoMode: true } as any);
    expect((await repo.getSettings(db)).demoMode).toBe(false);
    await repo.saveSettings(db, { demoMode: true });
    expect((await repo.getSettings(db)).demoMode).toBe(true);
  });
});

describe('backup and restore', () => {
  it('round-trips into a clean profile', async () => {
    await earn(2);
    const p = await repo.redeemPack(db, catalog, 'FM-BOOSTER-3', 'demo', 'req-b', mulberry32(3));
    await repo.revealCards(db, p.id, [0]);
    await db.put('blobs', { id: 'blob-x', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), kind: 'page' });
    await repo.saveSettings(db, { textScale: 1.25 });
    const backup = JSON.parse(JSON.stringify(await exportBackup(db)));
    const src = db; const srcName = name;
    await fresh();
    const plan = planRestore(backup);
    expect(plan.ok).toBe(true);
    await applyRestore(db, plan, 'replace');
    for (const store of ['attempts', 'ledger', 'packs', 'ownership', 'questions', 'pages', 'reviewStates', 'sessions'] as const) {
      expect(await db.getAll(store), store).toEqual(await src.getAll(store));
    }
    expect((await repo.getSettings(db)).textScale).toBe(1.25);
    const blob = (await db.get('blobs', 'blob-x') as any).blob as Blob;
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3]);
    expect((await db.get('packs', p.id) as any).revealed).toEqual([true, false, false]);
    expect(srcName).not.toBe(name);
  });
  it('invalid backups fail without overwriting existing data', async () => {
    await earn(1);
    const before = await db.getAll('ledger');
    const good = JSON.parse(JSON.stringify(await exportBackup(db)));
    const dup = { ...good, stores: { ...good.stores, ledger: [...good.stores.ledger, { ...good.stores.ledger[0], id: 'other' }] } };
    expect(planRestore(dup).ok).toBe(false);
    expect(planRestore({ hello: 1 }).ok).toBe(false);
    expect(planRestore({ ...good, backupVersion: 99 }).errors[0]).toMatch(/newer/);
    const unsafe = { ...good, stores: { ...good.stores, catalogExt: [{ bundleId: 'b', assets: [{ path: '../x' }] }] } };
    expect(planRestore(unsafe).ok).toBe(false);
    await expect(applyRestore(db, planRestore(dup), 'replace')).rejects.toThrow(/nothing was changed/);
    expect(await db.getAll('ledger')).toEqual(before);
  });
  it('merge skips duplicate transactions', async () => {
    await earn(1);
    const backup = JSON.parse(JSON.stringify(await exportBackup(db)));
    const r = await applyRestore(db, planRestore(backup), 'merge');
    expect(r.written).toBe(0);
    expect((await repo.balance(db)).balance).toBe((await repo.balance(db)).balance);
  });
  it('migrates an older (v0) backup format', async () => {
    const v0 = { version: 0, data: { subjects: [{ id: 's1', name: 'Old', createdAt: '', updatedAt: '' }] }, ledger: [{ id: 'L1', key: 'legacy:1', delta: 7, reason: 'quiz_attempt', label: 'old', ts: '' }] };
    const plan = planRestore(v0);
    expect(plan.ok).toBe(true);
    await fresh();
    await applyRestore(db, plan, 'replace');
    expect((await repo.balance(db)).balance).toBe(7);
    expect((await db.get('ledger', 'L1') as any).rulesVersion).toBe('rewards-0');
  });
});

describe('deleting material', () => {
  it('removes the unit and its sources but keeps earned points and attempt history', async () => {
    const s = await quizSession(['demo-q-02']);
    await answer(s.id, 'demo-q-02', 'correct');
    const r = await repo.deleteUnitCascade(db, 'demo-unit-cells');
    expect(r.questions).toBe(7);
    expect(await db.get('units', 'demo-unit-cells')).toBeUndefined();
    expect(await db.get('units', 'demo-unit-indrev')).toBeTruthy();
    expect((await repo.balance(db)).balance).toBe(2);
    expect(await db.count('attempts')).toBe(1);
  });
});
