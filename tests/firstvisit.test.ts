import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { call, callJson } from '../src/adapters/sync/api';
import { SyncEngine, memoryKV } from '../src/adapters/sync/sync';
import { openPokerDb, type DB } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { quickUpload, FIRST_ROUND, FIRST_UNIT_NAME, type QuickState } from '../src/adapters/quickStart';
import type { PageReader } from '../src/adapters/autoBuild';
import type { ReadPage } from '../src/adapters/document/readFiles';
import { mockProvider, MOCK_PROMPT_VERSION } from '../src/adapters/ai/mock';
import { buildCatalog } from '../src/domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../src/domain/catalog/shipped';
import { isCollectible } from '../src/domain/economy/packs';
import { comingUpUnits } from '../src/domain/study/exams';
import { continuePlan, displayPrompt } from '../src/domain/study/session';
import { loadStudy } from '../src/adapters/storage/queries';
import type { Question, StudySession, Subject, Unit } from '../src/domain/study/types';

// Synthetic, non-personal sample text only.
const TEXT = [
  'Photosynthesis is the process plants use to turn light energy into chemical energy. It takes place in the chloroplasts of leaf cells. Chlorophyll is the green pigment that absorbs light.',
  'Osmosis is the movement of water across a partially permeable membrane. Diffusion moves particles from an area of high concentration to an area of low concentration.',
  'Mitochondria release energy from glucose during cellular respiration, which happens in every living cell. The nucleus contains the genetic material of the cell.',
  'The cell membrane controls what enters and leaves the cell. The cell wall gives plant cells their shape and support. Ribosomes are where proteins are made.',
];
const page = (text: string, i: number): ReadPage => ({ kind: 'text', name: `notes p${i + 1}`, text, warnings: [], checksum: `sum-${i}` });
const noReader: PageReader = async () => { throw new Error('should not read'); };
let n = 0;
const freshDb = () => openPokerDb(`fv${++n}`);
const catalog = buildCatalog([baseBundle(), ...shippedExpansions()]).catalog;

describe('first visit: quick upload', () => {
  it('asks only for the subject, files it under "My first upload", and starts a 5-card flashcard round', async () => {
    const db = await freshDb();
    const states: QuickState[] = [];
    const end = await quickUpload(db, 'Science', TEXT.map(page), [], { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader }, (s) => states.push(s));
    expect(end.stage).toBe('done');
    const subjects = (await db.getAll('subjects')) as Subject[];
    expect(subjects.map((s) => s.name)).toEqual(['Science']);
    const units = (await db.getAll('units')) as Unit[];
    expect(units.map((u) => u.name)).toEqual([FIRST_UNIT_NAME]);
    const session = (await db.get('sessions', end.sessionId!)) as StudySession;
    expect(session.activity).toBe('flashcards');
    expect(session.questionIds.length).toBe(Math.min(FIRST_ROUND, end.ready));
    const qs = await Promise.all(session.questionIds.map((id) => db.get('questions', id) as Promise<Question>));
    expect(qs.every((q) => q.status === 'approved')).toBe(true);
    // The round existed before the last questions were written (they keep coming in the background).
    if (end.ready > FIRST_ROUND) {
      const firstWithSession = states.findIndex((s) => s.sessionId);
      expect(states.slice(firstWithSession).some((s) => s.stage !== 'done')).toBe(true);
    }
  });

  it('a second upload with the same subject name goes into the same subject', async () => {
    const db = await freshDb();
    const o = { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader };
    await quickUpload(db, 'Science', [page(TEXT[0], 0)], [], o, () => {});
    await quickUpload(db, ' science ', [page(TEXT[1], 1)], [], o, () => {});
    expect(((await db.getAll('subjects')) as Subject[]).length).toBe(1);
  });

  it('material the admin sent goes into its own unit (reused if it exists) and can skip the first round', async () => {
    const db = await freshDb();
    const o = { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader, unitName: 'Chapter 4', firstRound: false };
    const a = await quickUpload(db, 'Biology', [page(TEXT[0], 0), page(TEXT[1], 1)], [], o, () => {});
    await quickUpload(db, 'biology', [page(TEXT[2], 2)], [], { ...o, unitName: ' chapter 4 ' }, () => {});
    expect(a.stage).toBe('done');
    expect(a.sessionId).toBeUndefined();
    expect(await db.getAll('sessions')).toHaveLength(0);
    expect(((await db.getAll('units')) as Unit[]).map((u) => u.name)).toEqual(['Chapter 4']);
    expect(((await db.getAll('questions')) as Question[]).filter((q) => q.status === 'approved').length).toBeGreaterThan(0);
  });

  it('refuses an empty subject or no pages', async () => {
    const db = await freshDb();
    const o = { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader };
    await expect(quickUpload(db, '  ', [page(TEXT[0], 0)], [], o, () => {})).rejects.toThrow(/subject/);
    await expect(quickUpload(db, 'Math', [], [], o, () => {})).rejects.toThrow(/page/);
  });
});

describe('after a round: keep practicing the same test', () => {
  it('the first 5-card round remembers its unit, and "see more" brings the rest of that unit, new cards first', async () => {
    const db = await freshDb();
    const end = await quickUpload(db, 'Science', TEXT.map(page), [], { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader }, () => {});
    const first = (await db.get('sessions', end.sessionId!)) as StudySession;
    expect(first.firstRound).toBe(true);
    const [unit] = (await db.getAll('units')) as Unit[];
    expect(first.selection).toEqual({ kind: 'units', unitIds: [unit.id] });
    const plan = continuePlan(first, { ...(await loadStudy(db)), now: new Date() }, () => 0.5);
    const all = ((await db.getAll('questions')) as Question[]).filter((q) => q.status === 'approved' && q.unitId === unit.id);
    expect(plan.activity).toBe('flashcards');
    expect(plan.questionIds).toHaveLength(all.length);
    const fresh = all.length - first.questionIds.length;
    expect(plan.questionIds.slice(0, fresh).some((id) => first.questionIds.includes(id))).toBe(false);
  });
  it('a quiz keeps its length and its test', async () => {
    const db = await freshDb();
    await quickUpload(db, 'Science', TEXT.map(page), [], { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader, firstRound: false }, () => {});
    const [unit] = (await db.getAll('units')) as Unit[];
    const prev = await repo.createSession(db, { activity: 'quiz', selection: { kind: 'units', unitIds: [unit.id] }, length: 2, feedback: 'immediate', questionIds: [] });
    const plan = continuePlan(prev, { ...(await loadStudy(db)), now: new Date() }, () => 0.5);
    expect(plan.selection).toEqual(prev.selection);
    expect(plan.questionIds.length).toBeLessThanOrEqual(2);
  });
  it('true/false questions say "True or false:" first, once', () => {
    expect(displayPrompt({ mode: 'tf', prompt: 'The nucleus holds DNA.' })).toBe('True or false: The nucleus holds DNA.');
    expect(displayPrompt({ mode: 'tf', prompt: 'True or false: water is wet.' })).toBe('True or false: water is wet.');
    expect(displayPrompt({ mode: 'flashcard', prompt: 'What is osmosis?' })).toBe('What is osmosis?');
  });
});

describe('first visit: achievement card', () => {
  it('ACH-001 is earned-only (never in packs or the shop)', () => {
    const card = catalog.cards.get('ACH-001')!;
    expect(card).toBeTruthy();
    expect(isCollectible(card, 'production')).toBe(false);
    expect(isCollectible(card, 'demo')).toBe(false);
  });

  it('is granted once, after the first finished study round, and waits to be shown', async () => {
    const db = await freshDb();
    const end = await quickUpload(db, 'Science', TEXT.map(page), [], { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader }, () => {});
    expect(await repo.grantAchievements(db, catalog, 'production')).toEqual([]);
    const s = (await db.get('sessions', end.sessionId!)) as StudySession;
    for (const id of s.questionIds) await repo.recordAttempt(db, { sessionId: s.id, questionId: id, response: 'x', result: 'correct', gradingOrigin: 'deterministic', assisted: false });
    await repo.endSession(db, s.id);
    const got = await repo.grantAchievements(db, catalog, 'production');
    expect(got.map((g) => g.cardId)).toEqual(['ACH-001']);
    expect(got[0].text).toBe('You just finished your first study session.');
    expect(await repo.grantAchievements(db, catalog, 'production')).toEqual([]);
    expect((await repo.unseenAchievements(db)).length).toBe(1);
    await repo.markAchievementSeen(db, got[0].key);
    expect((await repo.unseenAchievements(db)).length).toBe(0);
  });
});

describe('home: study everything coming up', () => {
  it('collects units with an upcoming test and the units on an upcoming final', () => {
    const now = new Date('2026-12-05T12:00:00');
    const ts = '2026-12-01T00:00:00Z';
    const subjects: Subject[] = [{ id: 's1', name: 'Science', finalDate: '2027-01-20', createdAt: ts, updatedAt: ts }, { id: 's2', name: 'Math', createdAt: ts, updatedAt: ts }];
    const units: Unit[] = [
      { id: 'u1', subjectId: 's1', name: 'Cells', createdAt: ts, updatedAt: ts },
      { id: 'u2', subjectId: 's2', name: 'Fractions', examDate: '2026-12-10', createdAt: ts, updatedAt: ts },
      { id: 'u3', subjectId: 's2', name: 'Decimals', examDate: '2026-11-01', createdAt: ts, updatedAt: ts },
    ];
    expect(comingUpUnits(subjects, units, now).sort()).toEqual(['u1', 'u2']);
  });
});

describe('admin: reset a player\'s progress', () => {
  async function setup() {
    const env = testEnv();
    const admin = client(env, '198.51.100.1');
    await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
    const { player } = await callJson<{ player: { id: string } }>(admin, 'POST', '/api/admin/players', { json: { name: 'Maya', pin: '2468' } });
    const signIn = async () => { const c = client(env); await callJson(c, 'POST', '/api/login', { json: { name: 'Maya', pin: '2468' } }); return c; };
    return { env, admin, playerId: player.id, signIn };
  }
  const studied = async (db: DB) => {
    await quickUpload(db, 'Science', TEXT.map(page), [], { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader }, () => {});
    expect((await db.count('questions'))).toBeGreaterThan(0);
  };

  it('keeps the account, clears the game everywhere, and a stale device cannot upload the old game back', async () => {
    const { admin, playerId, signIn } = await setup();
    const a = await freshDb(); const b = await freshDb();
    const ea = new SyncEngine({ api: await signIn(), db: a, playerId, kv: memoryKV() });
    const eb = new SyncEngine({ api: await signIn(), db: b, playerId, kv: memoryKV() });
    await studied(a);
    await ea.syncAll();
    await eb.syncAll();
    expect(await b.count('questions')).toBeGreaterThan(0);

    await callJson(admin, 'POST', `/api/admin/players/${playerId}/reset`);
    // The account is still there and still signs in.
    const list = await callJson<{ players: { id: string; name: string }[] }>(admin, 'GET', '/api/admin/players');
    expect(list.players.map((p) => p.name)).toEqual(['Maya']);
    await signIn();

    // Device B changes something before it hears of the reset: its upload is refused, then it clears and starts fresh.
    await repo.putSubject(b, 'History');
    await eb.push();
    expect(eb.resetSeen).toBe(true);
    expect(await b.count('questions')).toBe(0);
    expect(await b.count('subjects')).toBe(0);
    expect(eb.state.epoch).toBe(1);

    // Device A syncs: cleared too, and the server copy is the fresh one.
    expect(await ea.syncAll()).toBe(true);
    expect(await a.count('questions')).toBe(0);
    expect((await repo.balance(a)).balance).toBe(0);
    expect(ea.state.epoch).toBe(1);

    // An old app that doesn't know about resets can't upload either.
    const old = await call(await signIn(), 'PUT', '/api/save', { body: new Uint8Array([1]) as BodyInit, headers: { 'x-pm-base-rev': String(eb.state.rev) } });
    expect(old.status).toBe(409);

    // After catching up, both devices sync normally again.
    await studied(a);
    await ea.syncAll();
    expect(await eb.syncAll()).toBe(true);
    expect(await b.count('questions')).toBeGreaterThan(0);
  });

  it('only the admin can reset', async () => {
    const { playerId, signIn } = await setup();
    await expect(callJson(await signIn(), 'POST', `/api/admin/players/${playerId}/reset`)).rejects.toMatchObject({ status: 401 });
  });
});
