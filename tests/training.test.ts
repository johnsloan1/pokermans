import { describe, expect, it } from 'vitest';
import { TRAINING_PACKS, packById, itemOf, packQuestions, gradePackAnswer, detectPacks } from '../src/domain/training';
import { studySet } from '../src/domain/training/study';
import { grade, validateQuestion } from '../src/domain/study/grading';

const pt = packById('periodic-table')!;
const states = packById('us-states')!;
const cell = packById('animal-cell')!;

describe('Training Ground packs', () => {
  it('every pack has unique item keys, and every template makes questions', () => {
    for (const p of TRAINING_PACKS) {
      expect(new Set(p.items.map((i) => i.key)).size).toBe(p.items.length);
      for (const t of p.templates) expect(packQuestions(p, [t.id]).length, `${p.id}/${t.id}`).toBeGreaterThan(0);
      for (const s of p.subsets ?? []) for (const k of s.keys) expect(itemOf(p, k), `${p.id} subset ${s.id} key ${k}`).toBeTruthy();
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
    for (const p of TRAINING_PACKS) {
      const { questions, concepts } = studySet(p, p.templates.map((t) => t.id), undefined, 'unit-x', '2026-12-08T00:00:00Z');
      expect(concepts.length).toBe(p.templates.length);
      for (const q of questions) {
        expect(validateQuestion(q), q.id).toEqual([]);
        const right = q.mode === 'mcq' ? q.answer : q.answerRule ? String(q.answerRule.value) : q.answer;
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
