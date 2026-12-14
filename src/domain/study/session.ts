import { isChoiceQuiz, type Activity, type Question, type ReviewState, type SessionSelection, type StudySession, type Subject, type Unit } from './types';
import { QUIZ_MODES } from './grading';
import { isDue } from './scheduler';
import { examStudyUnits, interleaveBySubject } from './exams';
import { canBeChoice, siblingsFor } from './choices';

export interface PoolInput {
  questions: Question[];
  units: Unit[];
  /** Needed for kind 'exam'. */
  subjects?: Subject[];
  states: Map<string, ReviewState>;
  now: Date;
}

/**
 * Adaptive review leaves typed short answers out unless asked. Flashcards and the
 * multiple-choice quiz never ask you to type; the Practice Test always includes them.
 */
export const usesTypedShort = (a: Activity) => a === 'review';

/** Questions eligible for graded practice: approved only, in non-archived units. */
export function selectPool(sel: SessionSelection, activity: Activity, input: PoolInput): Question[] {
  const activeUnits = new Set(input.units.filter((u) => !u.archived).map((u) => u.id));
  let qs = input.questions.filter((q) => q.status === 'approved' && activeUnits.has(q.unitId));
  if (activity === 'flashcards') qs = qs.filter((q) => q.mode !== 'order'); // nothing to flip
  if (activity === 'test') qs = qs.filter((q) => QUIZ_MODES.has(q.mode));
  // Typed short answers are hard to get exactly right: left out unless asked for (or picked one by one).
  if (usesTypedShort(activity) && !sel.includeShort && sel.kind !== 'custom') qs = qs.filter((q) => q.mode !== 'short');
  if (isChoiceQuiz(activity)) { const approved = qs; qs = qs.filter((q) => canBeChoice(q, siblingsFor(q, approved, input.units))); }
  switch (sel.kind) {
    case 'units': { const s = new Set(sel.unitIds ?? []); qs = qs.filter((q) => s.has(q.unitId)); break; }
    case 'subject': {
      const s = new Set(input.units.filter((u) => u.subjectId === sel.subjectId).map((u) => u.id));
      qs = qs.filter((q) => s.has(q.unitId)); break;
    }
    case 'exam': {
      const subj = input.subjects?.find((x) => x.id === sel.subjectId);
      const s = new Set(subj ? examStudyUnits(subj, input.units, sel.exam ?? 'final', input.now, sel.includeUpcoming).included.map((u) => u.id) : []);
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

/** Share of a card's answers so far that were misses (0 when never seen). */
export function missRate(s: ReviewState | undefined): number {
  if (!s) return 0;
  const e = s.evidence;
  const miss = e.selfMissed + e.gradedIncorrect;
  const all = miss + e.selfKnown + e.selfUnsure + e.gradedCorrect;
  return all ? miss / all : 0;
}

/**
 * Flashcards: cards you missed last time first, then unsure ones, then the rest
 * with the most-often-missed earlier. (Cards not seen yet sit before cards you know.)
 */
export function flashcardRank(s: ReviewState | undefined): number {
  if (s?.cycleOutcome === 'miss') return 0;
  if (s?.cycleOutcome === 'unsure') return 1;
  if (!s?.lastReview) return 2;
  return 3 - missRate(s); // 2..3: higher miss rate comes sooner
}

/** Cards you missed last time: shown a second time near the end of a flashcard session. */
export function flashcardRepeats(qs: Question[], states: Map<string, ReviewState>): string[] {
  return qs.filter((q) => states.get(q.id)?.cycleOutcome === 'miss').map((q) => q.id);
}

/**
 * Takes turns between picture questions (maps, diagrams, timelines) and the rest,
 * so a big map doesn't crowd a guide's own questions out of a short round. Keeps
 * the order inside each kind.
 */
export function mixPictures(qs: Question[]): Question[] {
  const pics = qs.filter((q) => q.figure);
  const rest = qs.filter((q) => !q.figure);
  if (!pics.length || !rest.length) return qs;
  const out: Question[] = [];
  for (let i = 0; i < Math.max(pics.length, rest.length); i++) {
    if (i < rest.length) out.push(rest[i]);
    if (i < pics.length) out.push(pics[i]);
  }
  return out;
}

/** Review orders due/missed first, then new, then the rest; flashcards put missed cards first. Others shuffle. */
export function orderPool(qs: Question[], activity: Activity, states: Map<string, ReviewState>, now: Date, rand: () => number): Question[] {
  const shuffled = [...qs];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  if (activity === 'flashcards') {
    const sorted = shuffled.sort((a, b) => flashcardRank(states.get(a.id)) - flashcardRank(states.get(b.id)));
    const isNew = (q: Question) => flashcardRank(states.get(q.id)) === 2;
    const at = sorted.findIndex(isNew);
    return at < 0 ? sorted : [...sorted.slice(0, at), ...mixPictures(sorted.filter(isNew)), ...sorted.slice(at).filter((q) => !isNew(q))];
  }
  if (activity !== 'review') return mixPictures(shuffled);
  const rank = (q: Question) => {
    const s = states.get(q.id);
    if (s?.cycleOutcome === 'miss' && isDue(s, now)) return 0;
    if (isDue(s, now)) return 1;
    if (!s?.lastReview) return 2;
    return 3;
  };
  return [0, 1, 2, 3].flatMap((r) => mixPictures(shuffled.filter((q) => rank(q) === r)));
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

/**
 * Order for a session. "Everything" spreads subjects out so it feels like a mixed
 * round; adaptive review keeps its priority bands and mixes subjects inside each band.
 */
export function orderSession(qs: Question[], sel: SessionSelection, activity: Activity, units: Unit[], states: Map<string, ReviewState>, now: Date, rand: () => number): Question[] {
  const ordered = orderPool(qs, activity, states, now, rand);
  if (sel.kind !== 'all') return ordered;
  if (activity === 'flashcards') {
    // Keep missed cards first, mixing subjects within each group.
    const groups = new Map<number, Question[]>();
    for (const q of ordered) { const r = Math.min(3, Math.floor(flashcardRank(states.get(q.id)))); groups.set(r, [...(groups.get(r) ?? []), q]); }
    return [0, 1, 2, 3].flatMap((r) => interleaveBySubject(groups.get(r) ?? [], units));
  }
  if (activity !== 'review') return interleaveBySubject(ordered, units);
  const band = (q: Question) => {
    const st = states.get(q.id);
    if (st?.cycleOutcome === 'miss' && isDue(st, now)) return 0;
    if (isDue(st, now)) return 1;
    if (!st?.lastReview) return 2;
    return 3;
  };
  const out: Question[] = [];
  for (let b = 0; b <= 3; b++) out.push(...interleaveBySubject(ordered.filter((q) => band(q) === b), units));
  return out;
}

/**
 * "Continue practicing this test": a new round over the same test (same units,
 * subject or exam, same activity). Cards from the round just finished go last, so
 * you see new ones first. Flashcards use every card; other activities keep the
 * round's length. After the first 5-card round, this is "see more flash cards".
 */
export function continuePlan(prev: StudySession, input: PoolInput, rand: () => number): { activity: Activity; selection: SessionSelection; length: number | null; questionIds: string[]; repeat: string[] } {
  const activity: Activity = prev.activity === 'choice' ? 'quiz' : prev.activity;
  const selection = prev.selection;
  const pool = selectPool(selection, activity, input);
  const ordered = orderSession(pool, selection, activity, input.units, input.states, input.now, rand);
  const seen = new Set(prev.questionIds);
  const fresh = [...ordered.filter((q) => !seen.has(q.id)), ...ordered.filter((q) => seen.has(q.id))];
  const length = activity === 'flashcards' || prev.length === null ? (activity === 'flashcards' ? fresh.length : null) : Math.min(prev.length, fresh.length);
  const ids = (length === null ? fresh : fresh.slice(0, length)).map((q) => q.id);
  return { activity, selection, length, questionIds: ids, repeat: activity === 'flashcards' ? flashcardRepeats(pool, input.states) : [] };
}

/** True/false questions say so up front. */
export function displayPrompt(q: Pick<Question, 'mode' | 'prompt'>): string {
  if (q.mode !== 'tf' || /^\s*true\s*(or|\/)\s*false\b/i.test(q.prompt)) return q.prompt;
  return `True or false: ${q.prompt.trim()}`;
}
