import { describe, expect, it } from 'vitest';
import { grade, normalizeAnswer, validateQuestion } from '../src/domain/study/grading';
import { applyAttempt, masteryOf, isDue } from '../src/domain/study/scheduler';
import { advance, currentQuestionId, isFinished, selectPool } from '../src/domain/study/session';
import type { Question, StudySession } from '../src/domain/study/types';

const q = (p: Partial<Question>): Question => ({ id: 'q1', unitId: 'u', conceptIds: ['c'], mode: 'short', prompt: 'p ____', answer: 'ribosome', sourceRefs: [], status: 'approved', revision: 1, origin: { kind: 'manual' }, createdAt: '', updatedAt: '', ...p });
const DAY = 86400_000;

describe('grading', () => {
  it('normalises case, spacing, punctuation and articles', () => {
    expect(normalizeAnswer('  The   Ribosome. ')).toBe('ribosome');
    expect(grade(q({ accepted: ['ribosomes'] }), 'Ribosomes!')).toBe('correct');
    expect(grade(q({}), 'nucleus')).toBe('incorrect');
    expect(grade(q({}), '')).toBe('incorrect');
  });
  it('MCQ and true/false are deterministic', () => {
    const m = q({ mode: 'mcq', answer: 'B', choices: ['A', 'B'] });
    expect(grade(m, 'B')).toBe('correct');
    expect(grade(m, 'A')).toBe('incorrect');
    expect(grade(q({ mode: 'tf', answer: 'false' }), 'False')).toBe('correct');
    expect(grade(q({ mode: 'tf', answer: 'false' }), 'true')).toBe('incorrect');
  });
  it('numeric answers only with explicit rules', () => {
    const n = q({ answerRule: { kind: 'numeric', value: 9.81, tolerance: 0.05, unit: 'm/s2' } });
    expect(grade(n, '9.8 m/s2')).toBe('correct');
    expect(grade(n, '9.8')).toBe('correct');
    expect(grade(n, '10')).toBe('incorrect');
    expect(grade(n, '9.8 km')).toBe('incorrect');
  });
  it('long sentence answers are not exact-string graded', () => {
    expect(grade(q({ answer: 'controls what enters and leaves the cell' }), 'lets stuff in and out')).toBe('needs_self_check');
    expect(grade(q({ mode: 'flashcard' }), 'x')).toBe('needs_self_check');
  });
  it('MCQ correct answer must appear exactly once', () => {
    expect(validateQuestion(q({ mode: 'mcq', answer: 'A', choices: ['A', 'B'] }))).toEqual([]);
    expect(validateQuestion(q({ mode: 'mcq', answer: 'C', choices: ['A', 'B'] })).length).toBeGreaterThan(0);
    expect(validateQuestion(q({ mode: 'mcq', answer: 'A', choices: ['A', 'a', 'B'] })).length).toBeGreaterThan(0);
  });
});

describe('scheduler', () => {
  const t0 = new Date('2026-01-01T10:00:00Z');
  const ok = { questionId: 'q1', conceptIds: ['c'], result: 'correct' as const, assisted: false, graded: true };
  it('successive independent successes step through 1, 3, 7, 14, 30 days', () => {
    let s = undefined as any; let now = t0; const gaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = applyAttempt(s, ok, now); s = r.state;
      gaps.push(Math.round((Date.parse(s.due) - now.getTime()) / DAY));
      now = new Date(Date.parse(s.due) + 1000);
    }
    expect(gaps).toEqual([1, 3, 7, 14, 30, 30]);
    expect(masteryOf(s)).toBe('retained');
  });
  it('a miss shortens the interval and preserves history', () => {
    let r = applyAttempt(undefined, ok, t0);
    r = applyAttempt(r.state, ok, new Date(t0.getTime() + 2 * DAY));
    const before = r.state.evidence.gradedCorrect;
    r = applyAttempt(r.state, { ...ok, result: 'incorrect' }, new Date(t0.getTime() + 6 * DAY));
    expect(r.state.step).toBe(-1);
    expect((Date.parse(r.state.due!) - (t0.getTime() + 6 * DAY)) / 3600_000).toBe(20);
    expect(r.state.evidence.gradedCorrect).toBe(before);
    expect(r.state.evidence.gradedIncorrect).toBe(1);
  });
  it('repeats before the item is due stay in the same cycle', () => {
    const a = applyAttempt(undefined, ok, t0);
    const b = applyAttempt(a.state, ok, new Date(t0.getTime() + 60_000));
    expect(b.cycle).toBe(a.cycle);
    expect(b.firstInCycle).toBe(false);
    expect(b.state.step).toBe(0);
  });
  it('recovery: first correct in the cycle after a missed cycle', () => {
    const a = applyAttempt(undefined, { ...ok, result: 'incorrect' }, t0);
    const sameCycle = applyAttempt(a.state, ok, new Date(t0.getTime() + 60_000));
    expect(sameCycle.recovered).toBe(false);
    const later = applyAttempt(sameCycle.state, ok, new Date(t0.getTime() + 21 * 3600_000));
    expect(later.cycle).toBe(2);
    expect(later.recovered).toBe(true);
  });
  it('skips are not failures; no false mastery for unseen items', () => {
    const s = applyAttempt(undefined, { ...ok, result: 'skipped' }, t0).state;
    expect(s.evidence.gradedIncorrect).toBe(0);
    expect(masteryOf(s)).toBe('not_started');
    expect(masteryOf(undefined)).toBe('not_started');
    expect(isDue(s, t0)).toBe(false);
  });
  it('assisted correct answers do not advance the schedule', () => {
    const s = applyAttempt(undefined, { ...ok, assisted: true }, t0).state;
    expect(s.step).toBe(-1);
    expect(s.evidence.assisted).toBe(1);
  });
  it('one recognition answer is not mastery', () => {
    expect(masteryOf(applyAttempt(undefined, ok, t0).state)).toBe('learning');
  });
});

describe('session queue', () => {
  const s: StudySession = { id: 's', activity: 'quiz', selection: { kind: 'all' }, length: 2, feedback: 'immediate', questionIds: ['a', 'b'], cursor: 0, requeue: [], status: 'active', rewardsRulesVersion: 'x', startedAt: '' };
  it('re-queues a missed item once, later in the session', () => {
    let x = advance(s, true);
    expect(currentQuestionId(x)).toBe('b');
    x = advance(x, false);
    expect(currentQuestionId(x)).toBe('a');
    x = advance(x, true);
    expect(isFinished(x)).toBe(true);
  });
  it('only approved questions are used for graded practice', () => {
    const qs = [q({ id: '1' }), q({ id: '2', status: 'draft' }), q({ id: '3', mode: 'flashcard' })];
    const pool = selectPool({ kind: 'all', includeShort: true }, 'quiz', { questions: qs, units: [{ id: 'u', subjectId: 's', name: '', createdAt: '', updatedAt: '' }], states: new Map(), now: new Date() });
    expect(pool.map((x) => x.id)).toEqual(['1']);
  });
});
