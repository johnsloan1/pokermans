import type { Activity, Question, ReviewState, SessionSelection, StudySession, Unit } from './types';
import { QUIZ_MODES } from './grading';
import { isDue } from './scheduler';

export interface PoolInput {
  questions: Question[];
  units: Unit[];
  states: Map<string, ReviewState>;
  now: Date;
}

/** Questions eligible for graded practice: approved only, in non-archived units. */
export function selectPool(sel: SessionSelection, activity: Activity, input: PoolInput): Question[] {
  const activeUnits = new Set(input.units.filter((u) => !u.archived).map((u) => u.id));
  let qs = input.questions.filter((q) => q.status === 'approved' && activeUnits.has(q.unitId));
  if (activity === 'quiz') qs = qs.filter((q) => QUIZ_MODES.has(q.mode));
  switch (sel.kind) {
    case 'units': { const s = new Set(sel.unitIds ?? []); qs = qs.filter((q) => s.has(q.unitId)); break; }
    case 'subject': {
      const s = new Set(input.units.filter((u) => u.subjectId === sel.subjectId).map((u) => u.id));
      qs = qs.filter((q) => s.has(q.unitId)); break;
    }
    case 'due': qs = qs.filter((q) => isDue(input.states.get(q.id), input.now)); break;
    case 'missed': qs = qs.filter((q) => input.states.get(q.id)?.cycleOutcome === 'miss'); break;
    case 'new': qs = qs.filter((q) => !input.states.get(q.id)?.lastReview); break;
    case 'custom': { const s = new Set(sel.questionIds ?? []); qs = qs.filter((q) => s.has(q.id)); break; }
    case 'all': default: break;
  }
  return qs;
}

/** Review activity orders due/missed first, then new, then the rest. Others shuffle. */
export function orderPool(qs: Question[], activity: Activity, states: Map<string, ReviewState>, now: Date, rand: () => number): Question[] {
  const shuffled = [...qs];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  if (activity !== 'review') return shuffled;
  const rank = (q: Question) => {
    const s = states.get(q.id);
    if (s?.cycleOutcome === 'miss' && isDue(s, now)) return 0;
    if (isDue(s, now)) return 1;
    if (!s?.lastReview) return 2;
    return 3;
  };
  return shuffled.sort((a, b) => rank(a) - rank(b));
}

export function currentQuestionId(s: StudySession): string | null {
  if (s.cursor < s.questionIds.length) return s.questionIds[s.cursor];
  const r = s.cursor - s.questionIds.length;
  return r < s.requeue.length ? s.requeue[r] : null;
}

export function isFinished(s: StudySession): boolean {
  return currentQuestionId(s) === null;
}

/** Advance; optionally re-queue the current item later in the session (practice only). */
export function advance(s: StudySession, requeueCurrent: boolean): StudySession {
  const qid = currentQuestionId(s);
  const next = { ...s, requeue: [...s.requeue], cursor: s.cursor + 1 };
  // Only re-queue items from the main pass, and only once each.
  if (requeueCurrent && qid && s.cursor < s.questionIds.length && !s.requeue.includes(qid)) next.requeue.push(qid);
  return next;
}

export function progressOf(s: StudySession): { done: number; total: number | null } {
  return { done: s.cursor, total: s.length === null ? null : s.questionIds.length + s.requeue.length };
}
