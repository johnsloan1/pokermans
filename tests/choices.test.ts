import { describe, expect, it } from 'vitest';
import { gradeDetail, isTypoOf } from '../src/domain/study/grading';
import { answerKind, asChoiceQuestion, canBeChoice, siblingsFor } from '../src/domain/study/choices';
import { selectPool } from '../src/domain/study/session';
import type { Question, QuestionMode, Unit } from '../src/domain/study/types';

const ts = '2026-12-01T00:00:00Z';
const unit = (id: string, subjectId: string): Unit => ({ id, subjectId, name: id, createdAt: ts, updatedAt: ts });
const q = (id: string, unitId: string, mode: QuestionMode, answer: string, extra: Partial<Question> = {}): Question => ({ id, unitId, conceptIds: [], mode, prompt: mode === 'cloze' ? `Fill ____ (${id})` : `Q ${id}`, answer, sourceRefs: [], status: 'approved', revision: 1, origin: { kind: 'manual' }, createdAt: ts, updatedAt: ts, ...extra });

const units = [unit('cells', 'bio'), unit('plants', 'bio'), unit('poems', 'eng')];

describe('forgiving spelling in typed answers', () => {
  const cloze = q('c1', 'cells', 'cloze', 'photosynthesis');
  it('accepts small typos and says so', () => {
    expect(gradeDetail(cloze, 'photosynthesis')).toEqual({ outcome: 'correct', spelling: false });
    expect(gradeDetail(cloze, 'photosynthisis')).toEqual({ outcome: 'correct', spelling: true });
    expect(gradeDetail(cloze, 'fotosynthesis').outcome).toBe('incorrect'); // first letter wrong
    expect(gradeDetail(cloze, 'photo').outcome).toBe('incorrect');
    expect(gradeDetail(q('c2', 'cells', 'short', 'chloroplast'), 'cholroplast')).toEqual({ outcome: 'correct', spelling: true }); // swapped letters
    expect(gradeDetail(q('c3', 'cells', 'short', 'Calvin Cycle'), 'calvin cylce').outcome).toBe('correct');
  });
  it('short words must be exact, and numbers are never fuzzy', () => {
    expect(isTypoOf('ATB', 'ATP')).toBe(false);
    expect(gradeDetail(q('n', 'cells', 'short', '1776'), '1775').outcome).toBe('incorrect');
  });
  it('a different real term from the same material is not a typo', () => {
    const mitosis = q('m', 'cells', 'cloze', 'mitosis');
    expect(gradeDetail(mitosis, 'mitosiss').outcome).toBe('correct');
    expect(gradeDetail(mitosis, 'mitosus', ['meiosis', 'mitosis']).outcome).toBe('correct');
    expect(gradeDetail(q('d', 'cells', 'cloze', 'diffusion'), 'difusion', ['fusion']).outcome).toBe('correct');
    expect(gradeDetail(q('o', 'cells', 'cloze', 'osmosis'), 'osmosiss', ['osmosiss']).outcome).toBe('incorrect');
  });
  it('true/false and multiple choice are unchanged', () => {
    expect(gradeDetail(q('t', 'cells', 'tf', 'true'), 'false').outcome).toBe('incorrect');
    expect(gradeDetail(q('x', 'cells', 'mcq', 'Nucleus', { choices: ['Nucleus', 'Nuclei', 'A', 'B'] }), 'Nuclei').outcome).toBe('incorrect');
  });
});

describe('multiple choice practice', () => {
  const qs = [
    q('a', 'cells', 'flashcard', 'Mitochondria'),
    q('b', 'cells', 'cloze', 'Ribosome'),
    q('c', 'cells', 'short', 'Nucleus'),
    q('d', 'plants', 'flashcard', 'Chloroplast'),
    q('e', 'cells', 'tf', 'true'),
    q('f', 'cells', 'flashcard', 'A long explanation that is far too long to be a choice in a list'),
    q('g', 'cells', 'mcq', 'Golgi', { choices: ['Golgi', 'Vacuole', 'Lysosome', 'Wall'] }),
    q('p', 'poems', 'flashcard', 'Sonnet'),
  ];
  it('turns short-answer cards into four choices from the same subject', () => {
    const sib = siblingsFor(qs[0], qs, units);
    const mc = asChoiceQuestion(qs[0], sib)!;
    expect(mc.mode).toBe('mcq');
    expect(mc.choices).toHaveLength(4);
    expect(mc.choices).toContain('Mitochondria');
    expect(mc.choices).not.toContain('Sonnet'); // other subject
    expect(mc.choices).not.toContain('true');
    expect(asChoiceQuestion(qs[0], sib)!.choices).toEqual(mc.choices); // same every time
    expect(gradeDetail(mc, 'Mitochondria').outcome).toBe('correct');
  });
  it('the Multiple choice activity only uses questions that work as multiple choice', () => {
    const pool = selectPool({ kind: 'all' }, 'choice', { questions: qs, units, states: new Map(), now: new Date() });
    expect(pool.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd', 'g']);
    expect(canBeChoice(qs[7], siblingsFor(qs[7], qs, units))).toBe(false); // only subject member: no wrong choices
  });
});

describe('answers of a few words', () => {
  it('accept the key words in any order, with a typo allowed in each', () => {
    const pair = q('p', 'cells', 'short', 'Ishamael and Moridin');
    expect(gradeDetail(pair, 'Moridin and Ishamael')).toEqual({ outcome: 'correct', spelling: false });
    expect(gradeDetail(pair, 'ishamael, moridin').outcome).toBe('correct');
    expect(gradeDetail(pair, 'Ishamel and Moridin')).toEqual({ outcome: 'correct', spelling: true });
    expect(gradeDetail(pair, 'Ishamael')).toMatchObject({ outcome: 'incorrect' });
    expect(gradeDetail(pair, 'Ishamael and Rand').outcome).toBe('incorrect');
  });
});

describe('typed short answers are optional', () => {
  const qs = [q('s1', 'cells', 'short', 'Nucleus'), q('c1', 'cells', 'cloze', 'Ribosome'), q('f1', 'cells', 'flashcard', 'Mitochondria'), q('m1', 'cells', 'mcq', 'Golgi', { choices: ['Golgi', 'Vacuole', 'Wall', 'Lysosome'] })];
  const input = { questions: qs, units, states: new Map(), now: new Date() };
  const ids = (sel: Parameters<typeof selectPool>[0], a: Parameters<typeof selectPool>[1]) => selectPool(sel, a, input).map((x) => x.id).sort();
  it('adaptive review leaves them out unless asked; the Practice Test always includes them', () => {
    expect(ids({ kind: 'all' }, 'review')).toEqual(['c1', 'f1', 'm1']);
    expect(ids({ kind: 'all', includeShort: true }, 'review')).toEqual(['c1', 'f1', 'm1', 's1']);
    expect(ids({ kind: 'all' }, 'test')).toEqual(['c1', 'm1', 's1']);
  });
  it('the quiz is multiple choice only: short answers and cards are turned into multiple choice, nothing is typed', () => {
    const quiz = selectPool({ kind: 'all' }, 'quiz', input);
    expect(quiz.map((x) => x.id).sort()).toEqual(['c1', 'f1', 'm1', 's1']);
    for (const x of quiz) expect(asChoiceQuestion(x, siblingsFor(x, qs, units))?.mode).toBe('mcq');
    const tf = q('t1', 'cells', 'tf', 'true');
    expect(selectPool({ kind: 'all' }, 'quiz', { ...input, questions: [...qs, tf] }).map((x) => x.id)).not.toContain('t1');
    expect(selectPool({ kind: 'all' }, 'test', { ...input, questions: [...qs, tf] }).map((x) => x.id)).toContain('t1');
    expect(ids({ kind: 'all' }, 'quiz')).toEqual(ids({ kind: 'all' }, 'choice')); // older sessions
  });
  it('flashcards keep them (nothing is typed), and so does a hand-picked retry in review', () => {
    expect(ids({ kind: 'all' }, 'flashcards')).toContain('s1');
    expect(ids({ kind: 'custom', questionIds: ['s1'] }, 'review')).toEqual(['s1']);
  });
});

describe('wrong choices are the same kind of answer', () => {
  const hist = [unit('cold-war', 'us')];
  const qs = [
    q('y1', 'cold-war', 'short', '1957'),
    q('n1', 'cold-war', 'short', 'Winston Churchill'),
    q('n2', 'cold-war', 'short', 'César Chávez'),
    q('n3', 'cold-war', 'short', 'Neil Armstrong'),
    q('n4', 'cold-war', 'short', 'Containment'),
    q('n5', 'cold-war', 'short', 'Richard Nixon'),
    q('y2', 'cold-war', 'cloze', '1962'),
    q('y3', 'cold-war', 'short', '1776'),
    q('p1', 'cold-war', 'short', '18'),
  ];
  const choicesOf = (id: string) => asChoiceQuestion(qs.find((x) => x.id === id)!, siblingsFor(qs.find((x) => x.id === id)!, qs, hist))!.choices!;
  it('recognises years, decades, numbers, dates and names', () => {
    expect(['1957', 'in 1945', '44 BC', '1960s', '18', '13 days', '75%', 'July 20, 1969', 'Neil Armstrong', 'Apollo 11'].map(answerKind))
      .toEqual(['year', 'year', 'year', 'decade', 'number', 'number', 'number', 'date', 'text', 'date']);
  });
  it('a year gets only years: nearby ones from the material, the rest made up nearby', () => {
    const c = choicesOf('y1');
    expect(c).toHaveLength(4);
    expect(c).toContain('1957');
    expect(c).toContain('1962'); // from the material, close enough
    expect(c).not.toContain('1776'); // too far off to be a fair guess
    for (const x of c) { expect(x).toMatch(/^\d{4}$/); expect(Math.abs(+x - 1957)).toBeLessThanOrEqual(11); }
    expect(new Set(c).size).toBe(4);
  });
  it('a name gets only names and terms, never a year or number', () => {
    for (const x of choicesOf('n1')) expect(x).not.toMatch(/\d/);
  });
  it('a number gets nearby numbers', () => {
    const c = choicesOf('p1');
    expect(c).toContain('18');
    for (const x of c) expect(x).toMatch(/^\d+$/);
  });
  it('a name with too few other names in the material stays a typed question', () => {
    const few = [q('a', 'cold-war', 'short', 'Winston Churchill'), q('b', 'cold-war', 'short', '1957'), q('c', 'cold-war', 'short', '1962'), q('d', 'cold-war', 'short', 'Nixon')];
    expect(canBeChoice(few[0], siblingsFor(few[0], few, hist))).toBe(false);
    expect(canBeChoice(few[1], siblingsFor(few[1], few, hist))).toBe(true); // years can always be made up
  });
});
