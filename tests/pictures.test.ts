import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openPokerDb } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { createSource } from '../src/adapters/ingest';
import { buildStudyMaterial } from '../src/adapters/autoBuild';
import { quickUpload } from '../src/adapters/quickStart';
import { addPackFromGuide, addPicturesFor, removePack, unitPacks, withPictures } from '../src/adapters/pictures';
import { mockProvider, MOCK_PROMPT_VERSION } from '../src/adapters/ai/mock';
import { itemsToAdd, packsToAdd } from '../src/domain/training/match';
import { loadPack, PACKS } from '../src/domain/training';
import { orderTemplateIds, studySet } from '../src/domain/training/study';
import { asChoiceQuestion, siblingsFor } from '../src/domain/study/choices';
import { grade, validateQuestion } from '../src/domain/study/grading';
import { mixPictures, orderPool, selectPool } from '../src/domain/study/session';
import type { Question } from '../src/domain/study/types';

// Synthetic sample guides.
const RIVERS = 'Rivers of Texas. The Rio Grande forms the border with Mexico. The Red River is the northern border. The Sabine River is the border with Louisiana. The Brazos is the longest river inside Texas. The Nueces was once claimed as the border.';
const CELL = 'The animal cell has many organelles. The nucleus holds DNA. Mitochondria release energy from glucose. The cell membrane controls what enters. Ribosomes make proteins for the cell.';
const PLANETS = 'The solar system has eight planets. Mercury and Venus are closest to the Sun. Jupiter and Saturn are gas giants. Uranus and Neptune are farthest away from the Sun.';

let n = 0;
async function guide(subject: string, text: string) {
  const db = await openPokerDb(`pics${++n}`);
  const s = await repo.putSubject(db, subject);
  const unit = await repo.putUnit(db, s.id, 'Unit 1');
  const src = await createSource(db, { unitId: unit.id, title: 'Guide', kind: 'text', checksum: `p${n}`, originals: [], pages: [{ text, textOrigin: 'pasted' }] });
  return { db, unit, src };
}
type Db = Awaited<ReturnType<typeof openPokerDb>>;
const allQs = async (db: Db) => (await db.getAll('questions')) as Question[];
const build = (db: Db, id: string, extra = {}) => buildStudyMaterial(db, id, { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: async () => { throw new Error('no photos'); }, ...extra });

describe('which packs an upload adds', () => {
  it('adds maps, diagrams and timelines the guide covers', () => {
    expect(packsToAdd(RIVERS, 'History')).toEqual(['texas-rivers']);
    expect(packsToAdd(CELL, 'Science')).toContain('animal-cell');
    expect(packsToAdd(PLANETS, 'Science')).toEqual(['solar-system']);
    expect(packsToAdd('Memorize each state capital: Austin, Texas; Sacramento, California; Albany, New York.', 'Social Studies')).toEqual(['us-states']);
    expect(packsToAdd(PLANETS, 'Period 4')).toEqual(['solar-system']); // a name that says nothing about the subject
  });
  it('does not add packs on stray words', () => {
    expect(packsToAdd('In this poem the image of the river is similar to the reflection in the mirror. The symbol repeats.', 'English')).toEqual([]);
    expect(packsToAdd('The poem uses a symbol as an element of style. The image is similar.', 'Homeroom')).toEqual([]);
    expect(packsToAdd('The era after the Civil War was called Reconstruction. Much later came the Great Depression.', 'US History')).toEqual([]);
    expect(packsToAdd('Paris is the capital of France. European capitals include Rome and Madrid.', 'Geography')).toEqual([]);
    expect(packsToAdd(PLANETS, 'Math')).toEqual([]);
    expect(packsToAdd('The Treaty of Paris ended the war in 1783.', 'History')).toEqual([]);
  });
  it('a Cold War unit that names a capital and a few states gets no states map', () => {
    // Synthetic, like a real review: "capital of" a country, North/South/West, and states in passing.
    const coldWar = ['Saigon was the capital of which country? South Vietnam', 'North Vietnam was led by Ho Chi Minh.',
      'The Soviets blockaded West Berlin.', 'Sweatt v. Painter was a Texas case.', 'The Little Rock Nine went to school in Arkansas.',
      'The Black Panthers began in Oakland, California.', 'Students were shot at Kent State in Ohio.', 'The March on Washington was in 1963.',
      'South Korea and North Korea', 'Roy Benavidez was from Texas.'].join('\n');
    expect(packsToAdd(coldWar, 'History')).toEqual([]);
    // A unit that is about the states still gets the map, with or without "capital of".
    expect(packsToAdd('What is the capital of Texas? Austin. Capital of Ohio? Columbus. Learn the state capital of each state.', 'Social Studies')).toEqual(['us-states']);
    expect(packsToAdd('Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii', 'Social Studies')).toEqual(['us-states']);
  });
  it('the states list has all 50, with two-word names kept whole', () => {
    const terms = PACKS.find((p) => p.id === 'us-states')!.terms!;
    expect(terms).toHaveLength(50);
    expect(terms).toEqual(expect.arrayContaining(['North Dakota', 'South Dakota', 'West Virginia', 'New Mexico', 'Rhode Island']));
    expect(terms).not.toEqual(expect.arrayContaining(['North']));
    expect(terms.filter((t) => ['North', 'South', 'West', 'Dakota'].includes(t))).toEqual([]);
  });
  it('a Texas mention in passing in long material is not enough', () => {
    const long = `${'The nation changed quickly in these years. '.repeat(90)} Texas joined. Reconstruction, the age of oil and the Great Depression followed.`;
    expect(packsToAdd(long, 'US History')).toEqual([]);
    expect(packsToAdd(long, 'Texas History')).toEqual([]); // one mention plus the subject's name
    expect(packsToAdd(`${long} Texas grew. Texas changed.`, 'Texas History')).toContain('texas-eras');
  });
  it('big maps use the places the guide names; small pictures are whole', async () => {
    const states = await loadPack('us-states');
    const keys = itemsToAdd(states, 'Know each state capital for Texas, Ohio, Maine, Iowa and Utah.')!;
    expect(keys).toHaveLength(5);
    expect(itemsToAdd(states, 'Learn all 50 states, for example Texas, Ohio, Maine, Iowa and Utah.')).toHaveLength(50);
    expect(itemsToAdd(await loadPack('animal-cell'), CELL)).toBeUndefined();
  });
});

describe('uploads put picture practice in the unit', () => {
  it('is in every study activity next to the guide’s own questions, and running again adds nothing', async () => {
    const { db, unit, src } = await guide('History', RIVERS);
    const r = await build(db, src.id);
    expect(r.pictures.map((p) => p.id)).toEqual(['texas-rivers']);
    const qs = await allQs(db);
    const input = { questions: qs, units: [unit], states: new Map(), now: new Date() };
    for (const a of ['flashcards', 'quiz', 'test', 'review'] as const) {
      const pool = selectPool({ kind: 'units', unitIds: [unit.id] }, a, input);
      expect(pool.some((q) => q.mode === 'locate'), a).toBe(true);
      expect(pool.some((q) => !q.figure), a).toBe(true);
    }
    await build(db, src.id);
    expect((await allQs(db)).filter((q) => q.figure)).toHaveLength(qs.filter((q) => q.figure).length);
  });
  it('a removed pack stays out after another upload, until the player adds it back', async () => {
    const { db, unit, src } = await guide('History', RIVERS);
    await build(db, src.id);
    const count = unitPacks(await allQs(db), unit.id)[0].count;
    expect(await removePack(db, unit.id, 'texas-rivers')).toBe(count);
    expect((await build(db, src.id)).pictures).toEqual([]);
    expect(unitPacks(await allQs(db), unit.id)).toEqual([]);
    expect(await addPackFromGuide(db, src.id, 'texas-rivers')).toBe(count);
    expect((await addPicturesFor(db, src.id)).packs[0].count).toBe(count);
  });
  it('the first 5-card round has up to two picture cards', async () => {
    const db = await openPokerDb(`pics${++n}`);
    const st = await quickUpload(db, 'Science', [{ text: CELL, kind: 'text', checksum: 'x', warnings: [] } as never], [], { writer: mockProvider, promptVersion: MOCK_PROMPT_VERSION, reader: async () => { throw new Error('no'); } }, () => {});
    expect(st.stage).toBe('done');
    const s = (await db.get('sessions', st.sessionId!)) as { questionIds: string[] };
    const qs = (await Promise.all(s.questionIds.map((id) => db.get('questions', id)))) as Question[];
    expect(qs).toHaveLength(5);
    expect(qs.filter((q) => q.figure).length).toBeGreaterThan(0);
    expect(qs.every((q) => q.mode !== 'order')).toBe(true);
    expect(withPictures(['a', 'b'], ['p'])).toEqual(['a', 'b']);
    expect(withPictures(['a', 'b', 'c', 'd'], ['p', 'q', 'r']).slice(0, 5)).toEqual(['a', 'b', 'c', 'p', 'q']);
  });
});

describe('picture questions in study rounds', () => {
  it('order puzzles are gradable, never shown already solved, and use every item once', async () => {
    let packs = 0;
    for (const info of PACKS) {
      const pack = await loadPack(info.id);
      const qs = studySet(pack, orderTemplateIds(pack), undefined, 'u', '').questions;
      if (!qs.length) continue;
      packs++;
      for (const q of qs) {
        expect(validateQuestion(q), q.id).toEqual([]);
        expect(grade(q, q.answer)).toBe('correct');
        expect(grade(q, q.choices!.join('>')), q.id).toBe('incorrect');
        expect([...q.choices!].sort()).toEqual(q.answer.split('>').sort());
      }
      const t = pack.templates.find((x) => x.kind === 'order')!;
      expect(qs.flatMap((q) => q.choices!).sort()).toEqual([...(t.keys ?? pack.items.map((i) => i.key))].sort());
    }
    expect(packs).toBe(6);
  });
  it('are used as they are in the quiz, and item keys never become wrong choices', async () => {
    const pack = await loadPack('solar-system');
    const unit = { id: 'u', subjectId: 's', name: 'U', createdAt: '', updatedAt: '' };
    const qs = studySet(pack, ['locate', 'name', 'puzzle'], undefined, 'u', '').questions;
    const loc = qs.find((q) => q.mode === 'locate')!;
    expect(asChoiceQuestion(loc, siblingsFor(loc, qs, [unit]))).toBe(loc);
    for (const q of qs) expect(siblingsFor(q, qs, [unit]).every((x) => x.mode !== 'locate' && x.mode !== 'order')).toBe(true);
    expect(selectPool({ kind: 'all' }, 'flashcards', { questions: qs, units: [unit], states: new Map(), now: new Date() }).some((q) => q.mode === 'order')).toBe(false);
  });
  it('a big map does not crowd out the guide in a short round', async () => {
    const states = studySet(await loadPack('us-states'), ['locate', 'capital-of'], undefined, 'u', '').questions;
    const own = Array.from({ length: 8 }, (_, i) => ({ ...states[0], id: `g${i}`, mode: 'flashcard' as const, figure: undefined }));
    for (const a of ['flashcards', 'quiz', 'test', 'review'] as const) {
      const first = orderPool([...states, ...own], a, new Map(), new Date(), Math.random).slice(0, 10);
      expect(first.filter((q) => !q.figure), a).toHaveLength(5);
    }
    expect(mixPictures([...states, ...own])).toHaveLength(states.length + 8);
  });
});
