import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { call, callJson } from '../src/adapters/sync/api';
import { openPokerDb } from '../src/adapters/storage/db';
import { addQuestionSet } from '../src/adapters/questionSets';
import { pendingMaterial, downloadMaterial } from '../src/adapters/sync/materials';
import { countQuestions, parseQuestionSet, SET_FILE_TYPE, type QuestionSet } from '../src/domain/study/questionSet';
import * as repo from '../src/adapters/storage/repo';
import type { Question, Unit } from '../src/domain/study/types';

// Synthetic material only.
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const raw = () => ({
  pokermansSet: 1, title: 'Science midterm', subject: 'Science',
  units: [
    { name: 'Unit 1: Cells', pages: [{ text: 'Cells are the basic unit of life.' }, { text: 'A graph of growth', image: PNG }], questions: [
      { mode: 'mcq', prompt: 'What is the basic unit of life?', answer: 'Cell', choices: ['Cell', 'Atom', 'Organ'], from: 'notes', number: 1, review: 'Unit 1' },
      { mode: 'tf', prompt: 'The graph goes up.', answer: 'true', page: 2, picture: true },
    ] },
    { name: 'Unit 2: Heat', questions: [{ mode: 'cloze', prompt: 'Heat moves from hot to ____.', answer: 'cold', from: 'general', why: 'Energy spreads out.' }] },
  ],
});
const good = (): QuestionSet => parseQuestionSet(raw()).set!;
let n = 0;
const freshDb = () => openPokerDb(`sets${++n}`);
const all = async (db: Awaited<ReturnType<typeof freshDb>>) => (await db.getAll('questions')) as Question[];

describe('question set files', () => {
  it('accepts a good set and refuses broken ones with the reason', () => {
    expect(parseQuestionSet(raw()).problems).toEqual([]);
    expect(countQuestions(good())).toBe(3);
    expect(parseQuestionSet({}).set).toBeNull();
    const bad = raw();
    (bad.units[0].questions[0] as { answer: string }).answer = 'Molecule';
    (bad.units[1].questions[0] as { prompt: string }).prompt = 'No blank';
    const r = parseQuestionSet(bad);
    expect(r.set).toBeNull();
    expect(r.problems.join(' ')).toMatch(/Unit 1: Cells, question 1: The correct answer must appear.*Unit 2: Heat, question 1: Cloze/);
    const pic = raw(); pic.units[0].pages![1] = { text: 'x' } as never;
    expect(parseQuestionSet(pic).problems.join()).toMatch(/needs a picture/);
    const svg = raw(); svg.units[0].pages![1] = { text: 'x', image: 'data:image/svg+xml;base64,AAAA' };
    expect(parseQuestionSet(svg).problems.join()).toMatch(/PNG, JPEG/);
  });
});

describe('adding a set on the player’s device', () => {
  it('puts questions into play in the right units, reusing units, and only once', async () => {
    const db = await freshDb();
    const s = await repo.putSubject(db, 'science');
    const u = await repo.putUnit(db, s.id, 'unit 2: heat');
    const r = await addQuestionSet(db, good());
    expect(r).toMatchObject({ added: 3, updated: 0 });
    const qs = await all(db);
    expect(qs.every((q) => q.status === 'approved' && q.origin.kind === 'import')).toBe(true);
    expect((await db.getAll('subjects'))).toHaveLength(1);
    expect(((await db.getAll('units')) as Unit[])).toHaveLength(2);
    expect(qs.find((q) => q.mode === 'cloze')).toMatchObject({ unitId: u.id, answerBasis: 'general', rationale: 'Energy spreads out.' });
    const graph = qs.find((q) => q.mode === 'tf')!;
    expect(graph.pagePicture).toBe(graph.sourceRefs[0].pageId);
    expect((await db.get('pages', graph.pagePicture!)).imageBlobId).toBeTruthy();
    expect(await addQuestionSet(db, good())).toMatchObject({ added: 0, updated: 0 });
    expect(await all(db)).toHaveLength(3);
  });
  it('a corrected copy fixes answers and adds new questions, but leaves the player’s own edits', async () => {
    const db = await freshDb();
    await addQuestionSet(db, good());
    const fix = (answer: string) => { const x = good(); x.units[0].questions[0].answer = answer; return x; };
    expect(await addQuestionSet(db, fix('Organ'))).toMatchObject({ added: 0, updated: 1 });
    expect(await addQuestionSet(db, fix('Atom'))).toMatchObject({ updated: 1 }); // can be corrected again
    const q = (await all(db)).find((x) => x.mode === 'mcq' && x.status === 'approved')!;
    expect(q.answer).toBe('Atom');
    await repo.reviseQuestion(db, q, { answer: 'Cell' });
    expect(await addQuestionSet(db, fix('Organ'))).toMatchObject({ updated: 0 });
  });
});

describe('server: question sets', () => {
  async function setup() {
    const env = testEnv();
    const admin = client(env, '198.51.100.1');
    await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
    const add = async (name: string) => {
      const { player } = await callJson<{ player: { id: string } }>(admin, 'POST', '/api/admin/players', { json: { name, pin: '1357' } });
      const api = client(env, `203.0.113.${++n}`);
      await callJson(api, 'POST', '/api/login', { json: { name, pin: '1357' } });
      return { id: player.id, api };
    };
    return { env, admin, maya: await add('Maya'), sam: await add('Sam') };
  }
  const upload = (api: Parameters<typeof call>[0], body: unknown) => call(api, 'POST', '/api/admin/sets', { body: JSON.stringify(body) });

  it('reaches only the players it is sent to, with no Claude use', async () => {
    const { env, admin, maya, sam } = await setup();
    expect((await upload(maya.api, raw())).status).toBe(401);
    expect((await upload(admin, { pokermansSet: 1 })).status).toBe(400);
    const { id } = (await (await upload(admin, raw())).json()) as { id: string };
    expect(await pendingMaterial(maya.api)).toHaveLength(0); // nobody gets it until it's sent
    expect((await call(maya.api, 'POST', `/api/admin/sets/${id}/send`, { json: { playerIds: [maya.id] } } as never)).status).toBe(401);
    await callJson(admin, 'POST', `/api/admin/sets/${id}/send`, { json: { playerIds: [maya.id], note: 'For Friday' } });
    expect(await callJson(admin, 'POST', `/api/admin/sets/${id}/send`, { json: { playerIds: [maya.id] } })).toEqual({ sent: 0 }); // still waiting: not sent twice
    expect(await pendingMaterial(sam.api)).toHaveLength(0);
    // A device still running the older app isn't offered something it can't open.
    expect((await callJson<{ drops: unknown[] }>(maya.api, 'GET', '/api/materials')).drops).toHaveLength(0);
    const [drop] = await pendingMaterial(maya.api);
    expect(drop).toMatchObject({ subject: 'Science', note: 'For Friday', files: [{ type: SET_FILE_TYPE }] });
    const [file] = await downloadMaterial(maya.api, drop);
    expect(parseQuestionSet(JSON.parse(await file.text())).set).toEqual(good());
    await callJson(maya.api, 'POST', `/api/materials/${drop.id}/applied`);
    const { sets } = await callJson<{ sets: { questions: number; units: string[]; sent: { name: string; appliedAt: string | null }[] }[] }>(admin, 'GET', '/api/admin/sets');
    expect(sets[0]).toMatchObject({ questions: 3, units: ['Unit 1: Cells', 'Unit 2: Heat'], sent: [{ name: 'Maya', appliedAt: expect.any(String) }] });
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_usage').first<{ n: number }>())!.n).toBe(0);
  });
  it('deleting a set keeps a copy that is already on its way', async () => {
    const { admin, maya } = await setup();
    const { id } = (await (await upload(admin, raw())).json()) as { id: string };
    await callJson(admin, 'POST', `/api/admin/sets/${id}/send`, { json: { playerIds: [maya.id] } });
    await callJson(admin, 'DELETE', `/api/admin/sets/${id}`);
    const [drop] = await pendingMaterial(maya.api);
    expect(await downloadMaterial(maya.api, drop)).toHaveLength(1);
  });
});
