import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { callJson } from '../src/adapters/sync/api';
import { AI_LIMITS, AI_MODEL } from '../worker/ai';
import { openPokerDb } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { createSource, groupPages, pagesOf } from '../src/adapters/ingest';
import { buildStudyMaterial, type PageReader } from '../src/adapters/autoBuild';
import { claudeWriter, CLAUDE_PROMPT_VERSION, CLAUDE_WRITER_ID } from '../src/adapters/ai/claude';
import { tidySections } from '../src/adapters/sections';
import { isBareKey, isQuestionPage, pickNotes, unitHeadings } from '../src/domain/sources/review';
import { isMixed } from '../src/adapters/document/readFiles';
import type { Question, Unit } from '../src/domain/study/types';
import type { Source, SourcePage } from '../src/domain/sources/types';

// Synthetic material only.
const NOTES = 'Conduction is the transfer of thermal energy by direct contact between particles. Metals are good conductors.';
const REVIEW = `Test Review - Unit 4: Heat
1. Thermal energy that moves by direct contact is called ___.
2. Which process moves energy through empty space?
A. Conduction
B. Convection
C. Radiation
3. A liquid is heated. What happens to its density?
A. It increases
B. It decreases`;
const FULL_KEY = REVIEW.replace('___', 'conduction').replace('empty space?', 'empty space? Answer: C').replace('density?', 'density? Answer: A');
const BARE_KEY = 'Unit 4: Heat ANSWER KEY\n1. conduction\n2. C\n3. A\n';

type Body = { system: string; messages: { content: string | { type: string; text?: string }[] }[] };
const textOf = (b: Body) => { const c = b.messages[0].content; return typeof c === 'string' ? c : c.map((x) => x.text ?? '').join('\n'); };
const kindOf = (b: Body) => /You write extra practice questions/.test(b.system) ? 'more' : /You turn review sheets/.test(b.system) ? 'review' : /You check the answers/.test(b.system) ? 'check' : /may be its answer key/.test(b.system) ? 'key' : /start of every page/.test(b.system) ? 'sections' : /transcribe photographs/.test(b.system) ? 'read' : 'write';

/** A fake Claude for every kind of request the app makes. */
function fakeClaude(over: Partial<Record<ReturnType<typeof kindOf>, (b: Body, n: number) => unknown>> = {}) {
  const sent: { kind: ReturnType<typeof kindOf>; text: string }[] = [];
  const more: typeof sent = [];
  const idsIn = (t: string, tag: string) => [...(t.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '').matchAll(/<page id="([^"]+)"/g)].map((m) => m[1]);
  const base = { concept: 'c', accepted: [], rationale: 'Because.', difficulty: 1, review: 'Unit 4: Heat', needs_picture: false };
  const std = {
    write: (b: Body) => ({ summary: '', concepts: [], questions: idsIn(textOf(b), 'pages').map((id) => ({ concept: 'c', mode: 'flashcard', prompt: `Card about ${id}`, answer: 'x', accepted: [], choices: [], rationale: '', difficulty: 1, page: id, excerpt: '' })) }),
    review: (b: Body) => {
      const [page] = idsIn(textOf(b), 'pages'), [note] = idsIn(textOf(b), 'notes');
      return { concepts: [{ key: 'c', title: 'Heat', page }], questions: [
        { ...base, page, number: '1', mode: 'cloze', prompt: 'Thermal energy that moves by direct contact is called ____.', choices: [], answer: 'conduction', basis: note ? 'notes' : 'general', source_page: note ?? '', excerpt: 'thermal energy by direct contact' },
        { ...base, page, number: '2', mode: 'mcq', prompt: 'Which process moves energy through empty space?', choices: ['Conduction', 'Convection', 'Radiation'], answer: 'Radiation', basis: 'general', source_page: '', excerpt: '' },
        { ...base, page, number: '3', mode: 'mcq', prompt: 'A liquid is heated. What happens to its density?', choices: ['It increases', 'It decreases'], answer: 'It decreases', basis: 'general', source_page: '', excerpt: '' },
      ] };
    },
    check: () => ({ answers: [{ n: 1, own_answer: 'conduction', proposed_ok: true }, { n: 2, own_answer: 'Radiation', proposed_ok: true }, { n: 3, own_answer: 'It decreases', proposed_ok: true }] }),
    key: (b: Body) => {
      const t = textOf(b), page = idsIn(t, 'pages')[0];
      const id = (p: RegExp) => [...t.matchAll(/<question id="(\d+)"[^>]*>\n([^\n]*)/g)].find((m) => p.test(m[2]))?.[1] ?? '';
      return { matches: [{ id: id(/direct contact/), answer: 'conduction', accepted: [], page }, { id: id(/empty space/), answer: 'Radiation', accepted: [], page }, { id: id(/density/), answer: 'It increases', accepted: [], page }] };
    },
    sections: () => ({ sections: [] }),
    more: () => ({ questions: [] }),
    read: () => ({ text: NOTES, readability: 'clear', note: '' }),
  };
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const b = (await new Request(input, init).json()) as Body;
    const kind = kindOf(b);
    // Extra questions after a build are kept apart so the counts below stay about the build itself.
    (kind === 'more' ? more : sent).push({ kind, text: textOf(b) });
    const out = (over[kind] ?? std[kind])(b, (kind === 'more' ? more : sent).filter((s) => s.kind === kind).length);
    return new Response(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: AI_MODEL, content: [{ type: 'text', text: JSON.stringify(out) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fetch: f, sent, more, kinds: () => sent.map((s) => s.kind) };
}

let n = 0;
async function setup(fake: ReturnType<typeof fakeClaude>, unitName = 'Heat', subject = '7th Grade Science') {
  const env = testEnv({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
  const admin = client(env, '198.51.100.1');
  await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
  await callJson(admin, 'POST', '/api/admin/players', { json: { name: 'Jack', pin: '1357' } });
  const player = client(env, '203.0.113.20');
  await callJson(player, 'POST', '/api/login', { json: { name: 'Jack', pin: '1357' } });
  const db = await openPokerDb(`rev${++n}`);
  await repo.saveSettings(db, { aiConsent: { [CLAUDE_WRITER_ID]: 'x' } });
  const s = await repo.putSubject(db, subject);
  const unit = await repo.putUnit(db, s.id, unitName);
  const add = (texts: (string | { text: string; image?: Blob; mixed?: boolean })[], unitId = unit.id) => createSource(db, {
    unitId, title: 'Guide', kind: 'pdf', checksum: `r${++n}`, originals: [],
    pages: texts.map((t) => (typeof t === 'string' ? { text: t, textOrigin: 'embedded' as const } : { ...t, textOrigin: 'embedded' as const })),
  });
  const noReader: PageReader = async () => { throw new Error('should not read'); };
  const build = (id: string, over: Partial<Parameters<typeof buildStudyMaterial>[2]> = {}) => buildStudyMaterial(db, id, { writer: claudeWriter(player), promptVersion: CLAUDE_PROMPT_VERSION, reader: noReader, ...over });
  const qs = async () => ((await db.getAll('questions')) as Question[]).filter((q) => q.status !== 'archived' && q.origin.provider !== 'training-ground');
  const find = async (p: RegExp) => (await qs()).find((q) => p.test(q.prompt))!;
  return { env, db, unit, subject: s, add, build, qs, find };
}

describe('telling question pages from notes', () => {
  it('knows reviews, worksheets, fill-in notes and answer keys', () => {
    expect(isQuestionPage(REVIEW)).toBe(true);
    expect(isQuestionPage('An object ___ will stay ___ unless acted on by an ___ ___.')).toBe(true);
    expect(isQuestionPage('Question 3\nWhat is the difference between an element and a compound?')).toBe(true);
    expect(isQuestionPage(NOTES)).toBe(false);
    expect(isBareKey(BARE_KEY)).toBe(true);
    expect(isBareKey('1. C 2. B 3. A 4. D 5. B')).toBe(true);
    expect(isBareKey(REVIEW)).toBe(false);
    expect(isBareKey('Key Ideas\n1. Heat moves\n2. Metal conducts\n3. Air insulates')).toBe(false);
    expect(isMixed('Includes all animals with backbones and more words.', 0.5)).toBe(true);
    expect(isMixed('A photo is decoration on this slide, which says it all.', 0.15)).toBe(false);
  });
  it('picks the notes that cover the questions, and always the key', () => {
    const p = (id: string, text: string) => ({ id, sourceId: 's', index: 1, text });
    const got = pickNotes([p('q', REVIEW)], [p('q', REVIEW), p('a', 'Taxonomy sorts living things into kingdoms and phyla.'), p('b', NOTES), p('k', BARE_KEY)]);
    expect(got.map((x) => x.id)).toEqual(['k', 'b']);
  });
  it('puts short slides together but keeps reviews, units and keys apart', () => {
    const page = (i: number, text: string) => ({ id: `p${i}`, index: i, text }) as SourcePage;
    const todo = [...Array.from({ length: 8 }, (_, i) => page(i + 1, NOTES)), page(9, REVIEW), page(10, BARE_KEY), page(11, NOTES)];
    const g = groupPages(todo, (p) => (p.index > 10 ? 'u2' : 'u1'), true, true);
    expect(g.map((x) => `${x.kind}:${x.pages.map((p) => p.index).join(',')}`)).toEqual(['notes:1', 'notes:2,3,4,5,6,7,8', 'review:9', 'notes:11', 'key:10']);
  });
});

describe('reviews without answers', () => {
  it('answers from the notes first, then general knowledge, and labels each', async () => {
    const fake = fakeClaude();
    const t = await setup(fake);
    const src = await t.add([NOTES, REVIEW]);
    const r = await t.build(src.id);
    expect(fake.kinds()).toEqual(['write', 'review', 'check']);
    expect(r.ready).toBe(4);
    const pages = await pagesOf(t.db, src.id);
    expect(await t.find(/direct contact/)).toMatchObject({ answerBasis: 'notes', status: 'approved', review: { title: 'Unit 4: Heat', number: '1' } });
    expect((await t.find(/direct contact/)).sourceRefs[0].pageId).toBe(pages[0].id);
    expect(await t.find(/empty space/)).toMatchObject({ answerBasis: 'general', status: 'approved', choices: ['Conduction', 'Convection', 'Radiation'] });
    // The check sees multiple-choice questions without the first answer.
    const check = fake.sent[2].text;
    expect(check).toContain('Which process moves energy');
    expect(check).not.toContain('<proposed>Radiation');
    expect(JSON.stringify(fake.sent)).not.toContain('Jack');
  });

  it('finds answers in notes that were uploaded separately', async () => {
    const t = await setup(fakeClaude());
    await t.build((await t.add([NOTES])).id);
    await t.build((await t.add([REVIEW])).id);
    expect((await t.find(/direct contact/)).answerBasis).toBe('notes');
  });

  it('sets a question aside when the second answer differs, and never claims notes it cannot quote', async () => {
    const fake = fakeClaude({
      check: () => ({ answers: [{ n: 1, own_answer: 'conduction', proposed_ok: true }, { n: 2, own_answer: 'Convection', proposed_ok: true }, { n: 3, own_answer: 'It decreases', proposed_ok: true }] }),
      review: (b) => {
        const ids = [...textOf(b).matchAll(/<page id="([^"]+)"/g)].map((m) => m[1]);
        const q = (number: string, prompt: string, answer: string, x: object) => ({ concept: 'c', accepted: [], rationale: '', difficulty: 1, review: '', needs_picture: false, page: ids[ids.length - 1], number, mode: 'mcq', prompt, choices: [answer, 'Convection', 'Other'], answer, basis: 'general', source_page: '', excerpt: '', ...x });
        return { concepts: [], questions: [q('1', 'One made up quote?', 'conduction', { basis: 'notes', source_page: ids[0], excerpt: 'words that are not there' }), q('2', 'Two disagree?', 'Radiation', {}), q('3', 'Three needs a graph?', 'It decreases', { needs_picture: true })] };
      },
    });
    const t = await setup(fake);
    await t.build((await t.add([NOTES, REVIEW])).id);
    expect((await t.find(/^One/)).answerBasis).toBe('general');
    expect(await t.find(/^Two/)).toMatchObject({ status: 'flagged', hint: expect.stringMatching(/two answers.*Convection/) });
    expect(await t.find(/^Three/)).toBeUndefined(); // its picture wasn't sent, so it can't be answered
  });
});

describe('an answer key added later', () => {
  for (const [name, key] of [['with the questions', FULL_KEY], ['with only numbers and answers', BARE_KEY]] as const) {
    it(`confirms and corrects earlier answers (${name})`, async () => {
      const fake = fakeClaude(name === 'with the questions' ? { review: (b, i) => {
        if (i === 1) return fakeReview(b);
        const r = fakeReview(b); r.questions.forEach((q) => { q.basis = 'page'; q.source_page = q.page; q.excerpt = 'Thermal energy that moves'; }); r.questions[2].answer = 'It increases'; return r;
      } } : {});
      const t = await setup(fake);
      await t.build((await t.add([NOTES, REVIEW])).id);
      const before = await t.find(/density/);
      expect(before).toMatchObject({ answer: 'It decreases', answerBasis: 'general' });
      await t.db.put('reviewStates', { questionId: before.id, step: 3, due: '2099-01-01T00:00:00.000Z' });
      const count = (await t.qs()).length;

      const k = await t.add([key]);
      const r = await t.build(k.id);
      expect(r.keyed).toEqual({ confirmed: 2, corrected: 1 });
      expect(await t.db.get('questions', before.id)).toMatchObject({ answer: 'It increases', answerBasis: 'key', status: 'approved', revision: 2, rationale: 'Corrected from your answer key.' });
      expect(await t.db.get('questions', `${before.id}@r1`)).toMatchObject({ answer: 'It decreases', status: 'archived' });
      expect((await t.find(/empty space/)).answerBasis).toBe('key');
      expect((await t.find(/density/)).sourceRefs[0].pageId).toBe((await pagesOf(t.db, k.id))[0].id);
      expect((await t.db.get('reviewStates', before.id) as { step: number }).step).toBe(-1); // comes up again soon
      expect((await t.qs()).length).toBe(count); // no duplicates from the key
    });
  }
  it('leaves questions the player edited alone', async () => {
    const t = await setup(fakeClaude());
    await t.build((await t.add([NOTES, REVIEW])).id);
    const q = await t.find(/density/);
    await repo.reviseQuestion(t.db, q, { answer: 'It decreases', prompt: 'My own version: density?' });
    await t.build((await t.add([BARE_KEY])).id);
    expect((await t.find(/My own version/)).answer).toBe('It decreases');
  });
});

describe("Claude's limit part way", () => {
  it('stops, says what is left, and carries on later without repeating anything', async () => {
    const fake = fakeClaude();
    const t = await setup(fake);
    const long = (i: number) => `Page ${i}. ${NOTES} `.repeat(12);
    const src = await t.add(Array.from({ length: 12 }, (_, i) => long(i + 1)));
    const me = (await t.env.DB.prepare('SELECT id FROM players').first<{ id: string }>())!.id;
    const use = (k: number) => Promise.all(Array.from({ length: k }, (_, i) => t.env.DB.prepare('INSERT INTO ai_usage (id, player_id, month, day, created_at, input_tokens, output_tokens, cost_micros) VALUES (?, ?, ?, ?, ?, 0, 0, 0)').bind(`x${i}`, me, '2000-01', new Date().toISOString().slice(0, 10), 'x').run()));
    await use(AI_LIMITS.pagesPerPlayerPerDay - 1);
    const r = await t.build(src.id);
    expect(fake.sent).toHaveLength(1); // one request left today; the next one is refused and nothing more is tried
    expect(r.waiting).toMatchObject({ pagesLeft: 8, message: expect.stringMatching(/today/) });
    expect(((await t.db.get('sources', src.id)) as Source).waiting?.pagesLeft).toBe(8);
    await t.env.DB.prepare("DELETE FROM ai_usage WHERE month = '2000-01'").run(); // the next day
    const r2 = await t.build(src.id);
    expect(r2.waiting).toBeUndefined();
    expect(((await t.db.get('sources', src.id)) as Source).waiting).toBeUndefined();
    expect(fake.sent).toHaveLength(3);
    expect(await t.qs()).toHaveLength(12);
  });

  it('a long scan gets questions while it is still being read, and unread pages wait', async () => {
    const fake = fakeClaude();
    const t = await setup(fake);
    const pic = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const src = await t.add(Array.from({ length: 15 }, () => ({ text: '', image: pic })));
    let reads = 0, at = -1;
    const { ApiError } = await import('../src/adapters/sync/api');
    const reader: PageReader = async () => { if (++reads > 13) throw new ApiError(429, "You've used Claude 60 times today."); return { text: `${reads} ${NOTES}`, origin: 'ai', confidence: 0.95, warnings: [] }; };
    const r = await t.build(src.id, { reader, fallbackReader: async () => { throw new Error('must not settle for the device reader'); }, onReady: () => { if (at < 0) at = reads; } });
    expect(at).toBe(12);
    expect(r.waiting?.pagesLeft).toBe(2);
    expect((await pagesOf(t.db, src.id)).filter((p) => !p.text)).toHaveLength(2);
  });
});

describe('a long file that covers several units', () => {
  it('becomes units of the same subject, with the questions in the right ones', async () => {
    const fake = fakeClaude({ sections: () => ({ sections: [{ title: 'Unit 1: Living things', from: 1, to: 11 }, { title: 'Unit 2: Heat', from: 12, to: 22 }] }) });
    const t = await setup(fake, 'My first upload');
    const texts = Array.from({ length: 22 }, (_, i) => (i === 10 ? `Review - Unit 1: Living things. ${NOTES}` : i === 21 ? `Review - Unit 2: Heat. ${NOTES}` : NOTES));
    expect(unitHeadings(texts.map((text) => ({ text })))).toHaveLength(2);
    const r = await t.build((await t.add(texts)).id);
    expect(r.units).toEqual(['Unit 1: Living things', 'Unit 2: Heat']);
    const units = (await t.db.getAll('units')) as Unit[];
    expect(units.map((u) => u.name).sort()).toEqual(['Unit 1: Living things', 'Unit 2: Heat']); // the placeholder unit took the first name
    const in1 = (await t.qs()).filter((q) => q.unitId === t.unit.id), in2 = (await t.qs()).filter((q) => q.unitId !== t.unit.id);
    expect([in1.length, in2.length]).toEqual([11, 11]);
  });
  it('refuses sections that make no sense, and leaves short files whole', async () => {
    expect(tidySections([{ title: 'A', from: 1, to: 30 }], 30)).toBeNull();
    expect(tidySections([{ title: 'A', from: 9, to: 12 }, { title: 'B', from: 13, to: 30 }], 30)).toBeNull();
    expect(tidySections([{ title: 'A', from: 1, to: 9 }, { title: 'B', from: 12, to: 28 }], 30)).toEqual([{ title: 'A', from: 1, to: 11 }, { title: 'B', from: 12, to: 30 }]);
    const fake = fakeClaude();
    const t = await setup(fake);
    await t.build((await t.add([`Unit 1: A ${NOTES}`, `Unit 2: B ${NOTES}`])).id);
    expect(fake.kinds()).not.toContain('sections');
  });
});

function fakeReview(b: Body) {
  const t = textOf(b);
  const page = [...t.matchAll(/<page id="([^"]+)"/g)].map((m) => m[1]).pop()!;
  const q = (number: string, mode: string, prompt: string, answer: string, choices: string[]) => ({ concept: 'c', accepted: [] as string[], rationale: '', difficulty: 1, review: 'Unit 4: Heat', needs_picture: false, page, number, mode, prompt, choices, answer, basis: 'general', source_page: '', excerpt: '' });
  return { concepts: [], questions: [
    q('1', 'cloze', 'Thermal energy that moves by direct contact is called ____.', 'conduction', []),
    q('2', 'mcq', 'Which process moves energy through empty space?', 'Radiation', ['Conduction', 'Convection', 'Radiation']),
    q('3', 'mcq', 'A liquid is heated. What happens to its density?', 'It decreases', ['It increases', 'It decreases']),
  ] };
}
