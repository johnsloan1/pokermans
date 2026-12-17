import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { call, callJson } from '../src/adapters/sync/api';
import { AI_MODEL, WRITER_LIMITS } from '../worker/ai';
import type { Env } from '../worker/index';
import { openPokerDb } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { createSource, pagesOf } from '../src/adapters/ingest';
import { buildStudyMaterial, countGenerated, startOver, type PageReader } from '../src/adapters/autoBuild';
import { claudeFixer, claudeWriter, CLAUDE_PROMPT_VERSION, CLAUDE_WRITER_ID } from '../src/adapters/ai/claude';
import { reportQuestion } from '../src/adapters/reportQuestion';
import { mockProvider, MOCK_PROMPT_VERSION } from '../src/adapters/ai/mock';
import type { Question } from '../src/domain/study/types';
import { addMoreQuestions, MORE_PROMPT_VERSION } from '../src/adapters/moreQuestions';

// Synthetic, non-personal sample text only.
const P1 = 'Photosynthesis is the process plants use to turn light energy into chemical energy. It takes place in the chloroplasts of leaf cells.';
const P2 = 'Osmosis is the movement of water across a partially permeable membrane. Diffusion moves particles from high to low concentration.';
const P3 = 'Mitochondria release energy from glucose during cellular respiration, which happens in every living cell.';

/** A fake Anthropic API that answers with the given JSON. Nothing real is called. */
function fakeClaude(answer: (body: Record<string, unknown>) => unknown, moreReply?: (body: Record<string, unknown>) => unknown) {
  const sent: Record<string, unknown>[] = [];
  const more: Record<string, unknown>[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = await new Request(input, init).json();
    // Extra questions after a build are kept apart so the counts stay about the build itself.
    const isMore = /You write extra practice questions/.test(String(body.system));
    (isMore ? more : sent).push(body);
    return new Response(JSON.stringify({
      id: 'msg_test', type: 'message', role: 'assistant', model: AI_MODEL,
      content: [{ type: 'text', text: JSON.stringify(isMore ? (moreReply ?? (() => ({ questions: [] })))(body) : answer(body)) }], stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 3000, output_tokens: 4000 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fetch: f, sent, more };
}

/** Writes questions for whatever page ids it was sent (ids read back out of the prompt). */
function writerReply(body: Record<string, unknown>) {
  const text = String((body.messages as { content: string }[])[0].content);
  const ids = [...text.matchAll(/<page id="([^"]+)"/g)].map((m) => m[1]);
  const qs = ids.flatMap((id) => [
    { concept: 'c1', mode: 'flashcard', prompt: `Card for ${id.slice(-2)}`, answer: 'An answer', accepted: [], choices: [], rationale: 'Because.', difficulty: 1, page: id, excerpt: '' },
    { concept: 'c1', mode: 'mcq', prompt: `Where does photosynthesis happen? (${id.slice(-2)})`, answer: 'Chloroplasts', accepted: [], choices: ['Chloroplasts', 'Mitochondria', 'Nucleus', 'Ribosomes'], rationale: '', difficulty: 1, page: id, excerpt: '' },
    { concept: 'c1', mode: 'tf', prompt: `Osmosis moves water (${id.slice(-2)})`, answer: 'True', accepted: [], choices: [], rationale: '', difficulty: 1, page: id, excerpt: '' },
    // Broken on purpose: the answer isn't among the choices, so it must be kept aside.
    { concept: 'c1', mode: 'mcq', prompt: `Broken ${id.slice(-2)}`, answer: 'Golgi', accepted: [], choices: ['A', 'B', 'C', 'D'], rationale: '', difficulty: 2, page: id, excerpt: '' },
  ]);
  // One question citing a page that wasn't sent: the server drops it.
  qs.push({ concept: 'c1', mode: 'flashcard', prompt: 'Stray', answer: 'x', accepted: [], choices: [], rationale: '', difficulty: 1, page: 'not-a-page', excerpt: '' });
  return { summary: 'Cells and energy.', concepts: ids.map((id) => ({ key: 'c1', title: 'Cell energy', page: id })), questions: qs };
}

async function setup(over: Partial<Env> = {}) {
  const env = testEnv(over);
  const admin = client(env, '198.51.100.1');
  await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
  await callJson(admin, 'POST', '/api/admin/players', { json: { name: 'Jack', pin: '1357' } });
  const player = client(env, '203.0.113.20');
  await callJson(player, 'POST', '/api/login', { json: { name: 'Jack', pin: '1357' } });
  return { env, player };
}

let n = 0;
async function localGuide(pages: { text: string; image?: Blob }[]) {
  const db = await openPokerDb(`auto${++n}`);
  const s = await repo.putSubject(db, 'Synthetic Science');
  const unitId = (await repo.putUnit(db, s.id, 'Cells unit')).id;
  const src = await createSource(db, {
    unitId, title: 'Made-up study guide', kind: 'mixed', checksum: `c${n}`, originals: [],
    pages: pages.map((p) => ({ text: p.text, textOrigin: p.text ? 'embedded' : 'none', image: p.image })),
  });
  return { db, unitId, src };
}
const allQs = async (db: Awaited<ReturnType<typeof openPokerDb>>) => (await db.getAll('questions')) as Question[];

describe('Claude question writer (server)', () => {
  it('is off without an API key', async () => {
    const { player } = await setup();
    const res = await call(player, 'POST', '/api/ai/make-questions', { json: { unitName: 'U', pages: [{ pageId: 'p1', index: 1, text: P1 }] } });
    expect(res.status).toBe(503);
  });

  it('sends only the unit name and page text, and drops questions citing unknown pages', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const out = await callJson<{ questions: { page: string }[] }>(player, 'POST', '/api/ai/make-questions', { json: { unitName: 'Cells unit', pages: [{ pageId: 'src-1-p1', index: 1, text: P1 }] } });
    expect(out.questions).toHaveLength(4);
    expect(out.questions.every((q) => q.page === 'src-1-p1')).toBe(true);
    const body = fake.sent[0];
    expect(body.model).toBe(AI_MODEL);
    expect(JSON.stringify(body)).toContain('Cells unit');
    expect(JSON.stringify(body)).toContain('chloroplasts');
    expect(JSON.stringify(body)).not.toContain('Jack');
    expect((body.output_config as { format: { type: string } }).format.type).toBe('json_schema');
  });

  it('checks request size and needs a signed-in player', async () => {
    const fake = fakeClaude(writerReply);
    const { env, player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const page = (i: number) => ({ pageId: `p${i}`, index: i, text: P1 });
    expect((await call(player, 'POST', '/api/ai/make-questions', { json: { pages: [] } })).status).toBe(400);
    expect((await call(player, 'POST', '/api/ai/make-questions', { json: { pages: Array.from({ length: WRITER_LIMITS.pagesPerRequest + 1 }, (_, i) => page(i)) } })).status).toBe(400);
    expect((await call(client(env), 'POST', '/api/ai/make-questions', { json: { pages: [page(1)] } })).status).toBe(401);
    expect(fake.sent).toHaveLength(0);
  });
});

describe('one-step study material', () => {
  const noReader: PageReader = async () => { throw new Error('should not read'); };

  it('upload → Claude writes questions → checked ones are ready to study, broken ones kept aside', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, unitId, src } = await localGuide([{ text: P1 }, { text: P2 }, { text: P3 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: new Date().toISOString() } });

    const r = await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    expect(r).toMatchObject({ ready: 9, needsLook: 3, pagesUsed: 3, pagesWithoutText: [], cancelled: false });
    const qs = await allQs(db);
    expect(qs.filter((q) => q.status === 'approved')).toHaveLength(9);
    expect(qs.filter((q) => q.status === 'flagged').every((q) => q.prompt.startsWith('Broken'))).toBe(true);
    expect(qs.every((q) => q.unitId === unitId && q.origin.kind === 'ai')).toBe(true);
    expect(qs.find((q) => q.mode === 'tf')!.answer).toBe('true');
    expect(fake.sent).toHaveLength(1); // 3 pages fit in one request

    // Running again sends nothing and changes nothing.
    const again = await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    expect(again.ready).toBe(0);
    expect(fake.sent).toHaveLength(1);
  });

  it('will not send anything to Claude without consent', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }]);
    await expect(buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader })).rejects.toThrow(/agreed/);
    expect(fake.sent).toHaveLength(0);
  });

  it('"look over first" leaves everything as drafts', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: 'x' } });
    const r = await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader, reviewFirst: true });
    expect(r).toMatchObject({ ready: 0, needsLook: 4 });
    expect((await allQs(db)).some((q) => q.status === 'approved')).toBe(false);
  });

  it('reads photos without text first, falling back to the device reader when Claude fails', async () => {
    const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' });
    const { db, src } = await localGuide([{ text: P1 }, { text: '', image: photo }, { text: '', image: photo }]);
    const failing: PageReader = async () => { throw new Error("This month's AI reading budget has been used up."); };
    const device: PageReader = async () => ({ text: P2, origin: 'ocr', confidence: 0.9, warnings: [] });
    const r = await buildStudyMaterial(db, src.id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: failing, fallbackReader: device });
    const pages = await pagesOf(db, src.id);
    expect(pages.map((p) => p.textOrigin)).toEqual(['embedded', 'ocr', 'ocr']);
    expect(r.notes.join(' ')).toMatch(/budget/);
    expect(r.ready).toBeGreaterThan(0);
    expect(r.pagesWithoutText).toEqual([]);
    expect((await allQs(db)).every((q) => q.origin.kind === 'mock-ai')).toBe(true);
  });
  it('also reads a slide or scanned page that has a picture and only a scrap of text', async () => {
    const pic = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
    const { db, src } = await localGuide([{ text: P1, image: pic }, { text: 'Diagram', image: pic }, { text: 'Diagram' }]);
    const seen: number[] = [];
    const reader: PageReader = async () => { seen.push(1); return { text: P2, origin: 'ai', confidence: 0.9, warnings: [] }; };
    await buildStudyMaterial(db, src.id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader });
    expect(seen).toHaveLength(1); // only the picture page with a scrap of text; not the full page, not the one without a picture
    expect((await pagesOf(db, src.id)).map((p) => p.textOrigin)).toEqual(['embedded', 'ai', 'embedded']);
  });
});

describe('on-device generator on a study guide', () => {
  // Synthetic guide in the usual shape: headings, term lines, review prompts, a wrapped line.
  const GUIDE = [
    'Unit 3 Review Guide',
    'Key terms',
    '- Saidin: the male half of the power that channelers draw on',
    '- Saidar – the female half of the power, used by many orders of scholars',
    'Review questions',
    '1. Name the two halves of the True Source and their respective users.',
    '2. Why did the old capital fall during the Long War?',
    'Explain how the treaty changed trade between the river towns.',
    'The river towns signed the Treaty of Lowmere in the third year of the war, which reopened',
    'trade along the eastern road.',
  ].join('\n');

  it('skips review prompts and instructions, and turns "Term: meaning" lines into cards', async () => {
    const out = await mockProvider.generateDrafts({ unitName: 'U', scope: 'source_only', pages: [{ sourceId: 's', pageId: 'p', index: 1, text: GUIDE }] });
    const prompts = out.questions.map((q) => q.prompt);
    expect(prompts.some((p) => /Name the two halves|Why did|Explain how/.test(p))).toBe(false);
    expect(out.questions.find((q) => q.mode === 'flashcard' && /Saidin/.test(q.prompt))?.answer).toBe('the male half of the power that channelers draw on');
    expect(out.questions.some((q) => /Saidar/.test(q.prompt))).toBe(true);
    // The wrapped sentence is joined back up before it's used.
    expect(out.questions.some((q) => q.mode === 'cloze' && /reopened trade along the eastern road/.test(q.prompt))).toBe(true);
  });

  it('a later Claude run replaces untouched on-device questions, keeping edited ones', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: GUIDE }]);
    const first = await buildStudyMaterial(db, src.id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader });
    expect(first.ready).toBeGreaterThan(1);
    const mine = (await allQs(db)).find((q) => q.origin.kind === 'mock-ai')!;
    await db.put('questions', { ...mine, revision: 2, prompt: 'My own edit' });

    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: 'x' } });
    const r = await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    expect(r.replaced).toBe(first.ready + first.needsLook - 1);
    const live = (await allQs(db)).filter((q) => q.status === 'approved');
    expect(live.filter((q) => q.origin.kind === 'mock-ai').map((q) => q.prompt)).toEqual(['My own edit']);
    expect(live.filter((q) => q.origin.kind === 'ai')).toHaveLength(3);
  });
});
const noReader: PageReader = async () => { throw new Error('should not read'); };

describe('starting over', () => {
  it('a new Claude version replaces older Claude questions; Start over makes a fresh set and keeps edits', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }, { text: P2 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: 'x' } });
    const opts = { writer: claudeWriter(player), reader: noReader };
    await buildStudyMaterial(db, src.id, { ...opts, promptVersion: 'claude-writer-1' });
    const r2 = await buildStudyMaterial(db, src.id, { ...opts, promptVersion: CLAUDE_PROMPT_VERSION });
    expect(r2.replaced).toBe(8); // 6 ready + 2 kept aside from the first version
    expect((await allQs(db)).filter((q) => q.status !== 'archived').every((q) => q.origin.promptVersion === CLAUDE_PROMPT_VERSION)).toBe(true);

    const edited = (await allQs(db)).find((q) => q.status === 'approved')!;
    await db.put('questions', { ...edited, revision: 2 });
    expect(await countGenerated(db, src.id)).toBe(7);
    expect(await startOver(db, src.id)).toBe(7);
    expect((await allQs(db)).filter((q) => q.status !== 'archived').map((q) => q.id)).toEqual([edited.id]);

    const r3 = await buildStudyMaterial(db, src.id, { ...opts, promptVersion: CLAUDE_PROMPT_VERSION });
    expect(r3).toMatchObject({ ready: 6, needsLook: 2, replaced: 0 });
    expect(fake.sent).toHaveLength(3);
  });

  it('an on-device run never replaces Claude questions', async () => {
    const fake = fakeClaude(writerReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: 'x' } });
    await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    const r = await buildStudyMaterial(db, src.id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader });
    expect(r.replaced).toBe(0);
    expect((await allQs(db)).filter((q) => q.origin.kind === 'ai' && q.status === 'approved')).toHaveLength(3);
  });
});

describe('reporting a question', () => {
  /** Answers the writer like writerReply, and the fixer with a replacement (or a drop when asked about "Card"). */
  function writerAndFixer(body: Record<string, unknown>) {
    if (!String(body.system).includes('reported one of the practice questions')) return writerReply(body);
    const text = String((body.messages as { content: string }[])[0].content);
    const id = text.match(/<page id="([^"]+)"/)![1];
    if (/Question: Card for/.test(text)) return { verdict: 'drop', explanation: 'Not worth a question.', questions: [] };
    return { verdict: 'replace', explanation: 'Asked about the place instead of the guide.', questions: [
      { concept: 'c1', mode: 'short', prompt: 'In which part of a leaf cell does photosynthesis happen?', answer: 'chloroplasts', accepted: ['chloroplast'], choices: [], rationale: '', difficulty: 1, page: id, excerpt: 'It takes place in the chloroplasts of leaf cells' },
    ] };
  }

  async function ready() {
    const fake = fakeClaude(writerAndFixer);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: 'x' } });
    await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    return { db, player, fake };
  }

  it("goes back to Claude, which writes a better question on the same idea", async () => {
    const { db, player, fake } = await ready();
    const bad = (await allQs(db)).find((q) => q.mode === 'mcq' && q.status === 'approved')!;
    const out = await reportQuestion(db, bad.id, "Doesn't make sense", claudeFixer(player));
    expect(out.outcome).toBe('replaced');
    expect(out.forOwner).toBeUndefined();
    const qs = await allQs(db);
    expect(qs.find((q) => q.id === bad.id)!.status).toBe('archived');
    const nq = qs.find((q) => q.id === out.newId)!;
    expect(nq).toMatchObject({ status: 'approved', supersedes: bad.id, conceptIds: bad.conceptIds, origin: { kind: 'ai' } });
    const sent = JSON.stringify(fake.sent[1]);
    expect(sent).toContain('Where does photosynthesis happen');
    expect(sent).toContain("Doesn't make sense");
    expect(sent).not.toContain('Jack');
  });

  it('Claude can drop it instead; on-device questions are just removed; no Claude means Review drafts', async () => {
    const { db, player } = await ready();
    const card = (await allQs(db)).find((q) => q.mode === 'flashcard')!;
    const dropped = await reportQuestion(db, card.id, 'Not worth studying', claudeFixer(player));
    expect(dropped).toMatchObject({ outcome: 'dropped' });
    expect(dropped.forOwner).toBeUndefined(); // Claude handled it
    expect((await db.get('questions', card.id) as Question).status).toBe('archived');

    const tf = (await allQs(db)).find((q) => q.mode === 'tf')!;
    const aside = await reportQuestion(db, tf.id, 'Too obvious', null);
    expect(aside).toMatchObject({ outcome: 'set_aside', forOwner: { reason: 'Too obvious', why: expect.stringMatching(/Claude isn’t turned on/), question: { id: tf.id, origin: 'Claude' } } });
    expect(JSON.stringify(aside.forOwner)).not.toContain(P1.slice(0, 30)); // the question only, never the page
    expect((await db.get('questions', tf.id) as Question).status).toBe('flagged');

    const { db: db2, src } = await localGuide([{ text: P1 }]);
    await buildStudyMaterial(db2, src.id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader });
    const m = (await allQs(db2))[0];
    expect(await reportQuestion(db2, m.id, 'Bad choices', claudeFixer(player))).toMatchObject({ outcome: 'removed' });
    expect((await db2.get('questions', m.id) as Question).status).toBe('archived');
  });
});

describe('no sample quizzes', () => {
  it('removes old built-in samples but keeps everything the player made', async () => {
    const db = await openPokerDb(`demo${++n}`);
    await repo.seedDemo(db);
    // The player put a unit of their own into a sample subject, and has their own subject too.
    const mine = await repo.putUnit(db, 'demo-subj-bio', 'My cells notes');
    const own = await repo.putSubject(db, 'Wheel of Time');
    const ownUnit = await repo.putUnit(db, own.id, 'Book 1');
    const src = await createSource(db, { unitId: ownUnit.id, title: 'Guide', kind: 'text', checksum: 'x', originals: [], pages: [{ text: P1, textOrigin: 'pasted' }] });

    expect(await repo.removeDemoStudy(db)).toBeGreaterThan(20);
    const subjects = (await db.getAll('subjects')) as { id: string; name: string; demo?: boolean }[];
    expect(subjects.map((s) => s.name).sort()).toEqual(['Biology', 'Wheel of Time']); // sample subject kept for the player's unit, renamed
    expect(subjects.every((s) => !s.demo)).toBe(true);
    expect(((await db.getAll('units')) as { id: string }[]).map((u) => u.id).sort()).toEqual([mine.id, ownUnit.id].sort());
    expect(((await db.getAll('questions')) as Question[]).filter((q) => q.origin.kind === 'demo')).toHaveLength(0);
    expect(((await db.getAll('sources')) as { id: string }[]).map((s) => s.id)).toEqual([src.id]);
    expect(await pagesOf(db, src.id)).toHaveLength(1);
    expect(await repo.removeDemoStudy(db)).toBe(0); // nothing left to remove
  });
});

describe('typed answers stay short', () => {
  it("Claude's short-answer and fill-in questions with long answers become flashcards", async () => {
    const fake = fakeClaude((body) => {
      const id = String((body.messages as { content: string }[])[0].content).match(/<page id="([^"]+)"/)![1];
      const base = { concept: 'c', accepted: [], choices: [], rationale: '', difficulty: 1, page: id, excerpt: '' };
      return { summary: '', concepts: [], questions: [
        { ...base, mode: 'short', prompt: 'Where do plants make sugar?', answer: 'chloroplasts' },
        { ...base, mode: 'short', prompt: 'What does photosynthesis do?', answer: 'It turns light energy into chemical energy' },
        { ...base, mode: 'cloze', prompt: 'Photosynthesis ____.', answer: 'turns light energy into chemical energy' },
      ] };
    });
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const out = await claudeWriter(player).generateDrafts({ unitName: 'U', scope: 'source_only', pages: [{ sourceId: 's', pageId: 'p1', index: 1, text: P1 }] });
    expect(out.questions.map((x) => x.mode)).toEqual(['short', 'flashcard', 'flashcard']);
    expect(JSON.stringify(fake.sent[0].system)).toContain('ONE word');
  });

  it('reports progress by stage for the progress screen', async () => {
    const { db, src } = await localGuide([{ text: P1 }, { text: P2 }]);
    const steps: string[] = [];
    await buildStudyMaterial(db, src.id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: noReader, onStep: (p) => steps.push(`${p.stage}:${p.done}/${p.total}`) });
    expect(steps[0]).toBe('writing:0/2');
    expect(steps).toContain('writing:2/2');
    expect(steps[steps.length - 1]).toBe('finishing:0/1');
  });
});

describe('more ways to ask', () => {
  const noReader: PageReader = async () => { throw new Error('should not read'); };
  /** Claude's extras: for each question sent, the other way round and a true/false, plus one repeat and one broken. */
  function moreReply(body: Record<string, unknown>) {
    const text = String((body.messages as { content: string }[])[0].content);
    const qs = [...text.matchAll(/<q n="(\d+)" type="[^"]*">\n<prompt>([^<]*)<\/prompt>\n<answer>([^<]*)<\/answer>/g)];
    return { questions: [
      ...qs.flatMap(([, n, prompt, answer]) => [
        { based_on: +n, mode: 'short', prompt: `Which term matches: ${prompt}?`, answer: answer.split(' ').slice(0, 2).join(' '), accepted: [], choices: [], rationale: 'r', difficulty: 1 },
        { based_on: +n, mode: 'tf', prompt: `True or false: ${prompt} (${n})`, answer: 'True', accepted: [], choices: [], rationale: 'r', difficulty: 1 },
      ]),
      { based_on: 1, mode: 'flashcard', prompt: qs[0][2], answer: 'same as before', accepted: [], choices: [], rationale: '', difficulty: 1 }, // repeats a question they have
      { based_on: 1, mode: 'mcq', prompt: 'Broken choices', answer: 'Not there', accepted: [], choices: ['A', 'B', 'C', 'D'], rationale: '', difficulty: 1 },
      { based_on: 99, mode: 'short', prompt: 'Based on nothing', answer: 'x', accepted: [], choices: [], rationale: '', difficulty: 1 },
    ] };
  }

  it('an upload also gets other ways to ask each question, linked to the one they came from', async () => {
    const fake = fakeClaude(writerReply, moreReply);
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: new Date().toISOString() } });
    const r = await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    const qs = (await allQs(db)).filter((q) => q.status === 'approved');
    const originals = qs.filter((q) => !q.moreFrom), extras = qs.filter((q) => q.moreFrom);
    expect(fake.more).toHaveLength(1);
    expect(extras).toHaveLength(originals.length * 2); // the repeat, the broken one and the orphan are dropped
    expect(r.extra).toBe(extras.length);
    for (const x of extras) {
      const from = originals.find((o) => o.id === x.moreFrom)!;
      expect(from).toBeTruthy();
      expect(x.conceptIds).toEqual(from.conceptIds);
      expect(x.sourceRefs).toEqual(from.sourceRefs);
      expect(x.origin).toMatchObject({ kind: 'ai', promptVersion: MORE_PROMPT_VERSION });
    }
    expect(extras.filter((q) => q.mode === 'tf').every((q) => q.answer === 'true')).toBe(true);

    // The button: questions that already have extras aren't sent again...
    expect(await addMoreQuestions(db, claudeWriter(player), extras[0].unitId)).toEqual({ added: 0, asked: 0 });
    expect(fake.more).toHaveLength(1);
    // ...unless the player asks for even more; what they already have is listed so it isn't repeated.
    await addMoreQuestions(db, claudeWriter(player), extras[0].unitId, { again: true });
    expect(fake.more).toHaveLength(2);
    expect(JSON.stringify(fake.more[1])).toContain('already_have');
  });

  it('a failed extra step never spoils the upload', async () => {
    const fake = fakeClaude(writerReply, () => 'not json at all');
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const { db, src } = await localGuide([{ text: P1 }]);
    await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: new Date().toISOString() } });
    const r = await buildStudyMaterial(db, src.id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader });
    expect(r.ready).toBeGreaterThan(0);
    expect(r.extra).toBe(0);
    expect(r.notes.join(' ')).toMatch(/Make more questions/);
  });
});
