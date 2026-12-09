import { beforeAll, describe, expect, it } from 'vitest';
import { PACKS, loadPack, itemOf, packQuestions, gradePackAnswer, detectPacks, popupText, type TrainingPack } from '../src/domain/training';
import { trainingSessionGrants, tierAmount } from '../src/domain/economy/rewards';
import { studySet } from '../src/domain/training/study';
import { grade, validateQuestion } from '../src/domain/study/grading';

let ALL: TrainingPack[] = [];
let pt: TrainingPack, states: TrainingPack, cell: TrainingPack;
beforeAll(async () => {
  ALL = await Promise.all(PACKS.map((p) => loadPack(p.id)));
  [pt, states, cell] = ['periodic-table', 'us-states', 'animal-cell'].map((id) => ALL.find((p) => p.id === id)!);
});

describe('Training Ground packs', () => {
  it('every pack has unique item keys, and every template makes questions', () => {
    for (const p of ALL) {
      expect(new Set(p.items.map((i) => i.key)).size).toBe(p.items.length);
      for (const t of p.templates.filter((x) => x.kind !== 'order')) expect(packQuestions(p, [t.id]).length, `${p.id}/${t.id}`).toBeGreaterThan(0);
      expect(p.items.length, p.id).toBeGreaterThan(3);
      for (const s of p.subsets ?? []) for (const k of s.keys) expect(itemOf(p, k), `${p.id} subset ${s.id} key ${k}`).toBeTruthy();
    }
  });

  it('no question names its own answer', () => {
    // Multiple-choice prompts may list the options; otherwise the answer must not appear as a word.
    for (const p of ALL) for (const t of p.templates.filter((x) => (x.kind === 'name' || x.kind === 'fact') && !x.choices)) {
      for (const q of packQuestions(p, [t.id])) {
        if (q.answer.length < 4 || q.id === 'tg-us-states-state-of-capital-OK') continue; // Oklahoma City can't help it
        const re = new RegExp(`\\b${q.answer.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        expect(re.test(q.prompt.toLowerCase()), `${p.id}/${t.id}: ${q.prompt}`).toBe(false);
      }
    }
  });

  it('periodic table: 118 elements in the right places with their facts', () => {
    expect(pt.items).toHaveLength(118);
    const f = (k: string) => itemOf(pt, k)!.facts!;
    expect(f('Fe')).toMatchObject({ number: '26', group: '8', period: '4', state: 'solid', kind: 'metal', family: 'transition metal' });
    expect(f('Hf')).toMatchObject({ group: '4', period: '6' });
    expect(f('Og')).toMatchObject({ number: '118', group: '18', period: '7' });
    expect(f('La').family).toBe('lanthanide');
    expect(f('U').family).toBe('actinide');
    expect(f('Cl')).toMatchObject({ mass: '35.45', state: 'gas', family: 'halogen', valence: '7' });
    expect(f('Br').state).toBe('liquid');
    expect(f('Hg').state).toBe('liquid');
    expect(f('Si').kind).toBe('metalloid');
    expect(f('Tc').massNumber).toBe('98');
    expect(f('He').valence).toBe('2');
    // No two elements drawn in the same box.
    const boxes = pt.items.map((i) => JSON.stringify(i.region[0]));
    expect(new Set(boxes).size).toBe(118);
  });

  it('US states: 50 real outlines, each with a capital and a label inside the map', () => {
    expect(states.items).toHaveLength(50);
    const [vx, vy, vw, vh] = states.figure.viewBox;
    for (const it of states.items) {
      const r = it.region[0];
      expect(r.kind === 'path' && r.d.length > 20, it.key).toBe(true);
      expect(it.tag!.x > vx && it.tag!.x < vx + vw && it.tag!.y > vy && it.tag!.y < vy + vh, it.key).toBe(true);
    }
    // Tiny states also get a clickable box.
    for (const k of ['RI', 'DE', 'CT', 'NJ', 'MA', 'MD']) expect(itemOf(states, k)!.region).toHaveLength(2);
    expect(itemOf(states, 'TX')!.facts!.capital).toBe('Austin');
    const regions = states.subsets!.filter((s) => s.id !== 'all').flatMap((s) => s.keys);
    expect(new Set(regions).size).toBe(50);
  });

  it('grades pack answers: symbols by case, masses by tolerance, alternate names', () => {
    const q = (tpl: string, key: string, pack = pt) => packQuestions(pack, [tpl], [key])[0];
    expect(gradePackAnswer(q('symbol-of', 'Co'), 'Co')).toBe(true);
    expect(gradePackAnswer(q('symbol-of', 'Co'), 'CO')).toBe(false);
    expect(gradePackAnswer(q('mass-of', 'Cl'), '35')).toBe(true);
    expect(gradePackAnswer(q('mass-of', 'Cl'), '36')).toBe(false);
    expect(gradePackAnswer(q('name', 'Al'), 'aluminium')).toBe(true);
    expect(gradePackAnswer(q('capital-of', 'MN', states), 'St. Paul')).toBe(true);
    expect(gradePackAnswer(q('capital-of', 'TX', states), 'austin')).toBe(true);
    expect(gradePackAnswer(q('locate', 'nucleus', cell), 'nucleus')).toBe(true);
    expect(gradePackAnswer(q('locate', 'nucleus', cell), 'nucleolus')).toBe(false);
    // Elements with no known mass or state skip those questions.
    expect(packQuestions(pt, ['mass-of'], ['Tc'])).toHaveLength(0);
    expect(packQuestions(pt, ['state-of'], ['Og'])).toHaveLength(0);
  });

  it('turns pack questions into valid study questions that grade correctly', () => {
    for (const p of ALL) {
      const { questions, concepts } = studySet(p, p.templates.map((t) => t.id), undefined, 'unit-x', '2026-12-08T00:00:00Z');
      expect(concepts.length, p.id).toBe(p.templates.filter((t) => t.kind !== 'order').length);
      for (const q of questions) {
        expect(validateQuestion(q), q.id).toEqual([]);
        const right = q.mode === 'mcq' ? q.answer : q.answerRule?.kind === 'numeric' ? String(q.answerRule.value) : q.answer;
        expect(grade(q, right), q.id).toBe('correct');
      }
    }
    const loc = studySet(states, ['locate'], ['TX'], 'u', '').questions[0];
    expect(loc.mode).toBe('locate');
    expect(grade(loc, 'OK')).toBe('incorrect');
  });

  it('spots packs in study-guide text', () => {
    const guide = 'Unit 3: Cells. Label each organelle: the nucleus, the mitochondria, the Golgi apparatus and the cell membrane.';
    expect(detectPacks(guide)[0]?.pack.id).toBe('animal-cell');
    expect(detectPacks('Elements on the periodic table: sodium, chlorine, the halogens and noble gas group.')[0]?.pack.id).toBe('periodic-table');
    expect(detectPacks('Memorize each state capital: Austin, Texas and Sacramento, California.')[0]?.pack.id).toBe('us-states');
    expect(detectPacks('The Treaty of Paris ended the war in 1783.')).toEqual([]);
  });
});

describe('Training Ground rewards', () => {
  const st = { distinctValid: 10, finished: true, allRight: false, questions: 10 };
  it('pays a big first completion, smaller ones after, and the last amount repeats', () => {
    const amt = (n: number) => trainingSessionGrants('p', 's', st, { completions: n, perfect: false })[0].delta;
    expect([0, 1, 2, 3, 4, 9].map(amt)).toEqual([25, 15, 10, 5, 5, 5]);
    expect(tierAmount([10, 5, 2], 7)).toBe(2);
  });
  it('pays the perfect bonus once, only for a full set all right', () => {
    const g = (o: Partial<typeof st>, perfect = false) => trainingSessionGrants('p', 's', { ...st, ...o }, { completions: 0, perfect }).map((x) => x.key);
    expect(g({ allRight: true })).toEqual(['tg-done:p:0', 'tg-perfect:p']);
    expect(g({ allRight: true }, true)).toEqual(['tg-done:p:0']);
    expect(g({ allRight: true, questions: 5, distinctValid: 5 })).toEqual(['tg-done:p:0']);
    expect(g({ finished: false })).toEqual([]);
    expect(g({ distinctValid: 3 })).toEqual([]);
  });
});

describe('math answers', () => {
  it('compares by value, keeps the minus sign and accepts fractions and pairs', async () => {
    const { mathEqual } = await import('../src/domain/study/grading');
    expect(mathEqual(['-2'], '2')).toBe(false);
    expect(mathEqual(['-2'], '−2')).toBe(true);
    expect(mathEqual(['0.75'], '3/4')).toBe(true);
    expect(mathEqual(['-1/2'], '-0.5')).toBe(true);
    expect(mathEqual(['2.25'], '2 1/4')).toBe(true);
    expect(mathEqual(['(3, -2)'], '3,-2')).toBe(true);
    expect(mathEqual(['(3, -2)'], '(-2, 3)')).toBe(false);
    expect(mathEqual(['undefined', 'no slope'], 'No slope')).toBe(true);
    expect(mathEqual(['2'], 'm = 2')).toBe(true);
    expect(mathEqual(['2'], '')).toBe(false);
  });
  it('math pack questions grade their own answers through study grading', async () => {
    const { grade } = await import('../src/domain/study/grading');
    const { studySet } = await import('../src/domain/training/study');
    for (const id of ['coordinate-plane', 'number-line', 'slope']) {
      const p = ALL.find((x) => x.id === id)!;
      const { questions } = studySet(p, p.templates.map((t) => t.id), undefined, 'u', 't');
      for (const q of questions.filter((x) => x.answerRule?.kind === 'math')) expect(grade(q, q.answer), q.id).toBe('correct');
      const neg = questions.find((q) => q.answerRule?.kind === 'math' && q.answer.startsWith('-'))!;
      expect(grade(neg, neg.answer.slice(1)), neg.id).toBe('incorrect');
    }
  });
});

describe('Explore bubble text', () => {
  it('names the capital with the state, and falls back to the label', async () => {
    const us = await loadPack('us-states');
    expect(popupText(us, itemOf(us, 'TX')!)).toBe('Austin, Texas');
    const pt = await loadPack('periodic-table');
    expect(popupText(pt, itemOf(pt, 'Fe')!)).toBe('Iron · atomic number 26');
    const rivers = await loadPack('texas-rivers');
    expect(popupText(rivers, rivers.items[0])).toBe(rivers.items[0].label);
  });
});
