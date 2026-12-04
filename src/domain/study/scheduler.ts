import schedulerJson from '../../content/config/scheduler.v1.json';
import type { AttemptResult, MasteryStatus, ReviewState } from './types';

export type SchedulerConfig = typeof schedulerJson;
export const schedulerConfig: SchedulerConfig = schedulerJson;

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export type Outcome = 'success' | 'unsure' | 'miss' | 'none';

/** How an attempt counts as evidence. Assisted correct answers do not advance the schedule. */
export function outcomeOf(result: AttemptResult, assisted: boolean): Outcome {
  switch (result) {
    case 'correct': return assisted ? 'unsure' : 'success';
    case 'self_known': return assisted ? 'unsure' : 'success';
    case 'self_unsure': return 'unsure';
    case 'incorrect':
    case 'self_missed':
    case 'dont_know': return 'miss';
    default: return 'none';
  }
}

export function newReviewState(questionId: string, conceptIds: string[], cfg: SchedulerConfig = schedulerConfig): ReviewState {
  return {
    questionId, conceptIds, cycle: 1, cycleAttempted: false, prevCycleMissed: false, step: -1, due: null, lastReview: null,
    evidence: { gradedCorrect: 0, gradedIncorrect: 0, selfKnown: 0, selfUnsure: 0, selfMissed: 0, assisted: 0, skipped: 0, successCycles: 0 },
    algorithmVersion: cfg.algorithmVersion,
  };
}

/**
 * Opens a new review cycle if the item's scheduled review has passed. Returns
 * a new state; the cycle number is what reward idempotency keys use.
 */
export function openCycle(prev: ReviewState, now: Date): ReviewState {
  if (prev.cycleAttempted && prev.due && now.getTime() >= Date.parse(prev.due)) {
    return { ...prev, cycle: prev.cycle + 1, cycleAttempted: false, prevCycleMissed: prev.cycleOutcome === 'miss', cycleOutcome: undefined };
  }
  return prev;
}

export interface ApplyResult {
  state: ReviewState;
  cycle: number;
  firstInCycle: boolean;
  /** First independent success in a cycle following a missed cycle. */
  recovered: boolean;
}

export function applyAttempt(
  prevOrNull: ReviewState | undefined,
  input: { questionId: string; conceptIds: string[]; result: AttemptResult; assisted: boolean; graded: boolean },
  now: Date,
  cfg: SchedulerConfig = schedulerConfig,
): ApplyResult {
  const base = openCycle(prevOrNull ?? newReviewState(input.questionId, input.conceptIds, cfg), now);
  const s: ReviewState = { ...base, conceptIds: input.conceptIds, evidence: { ...base.evidence } };
  const outcome = outcomeOf(input.result, input.assisted);
  const firstInCycle = !s.cycleAttempted && outcome !== 'none';
  const e = s.evidence;

  if (input.result === 'skipped') { e.skipped++; return { state: s, cycle: s.cycle, firstInCycle: false, recovered: false }; }

  if (input.assisted) e.assisted++;
  if (input.graded) {
    if (input.result === 'correct') e.gradedCorrect++;
    else if (input.result === 'incorrect' || input.result === 'dont_know') e.gradedIncorrect++;
  } else {
    if (input.result === 'self_known') e.selfKnown++;
    if (input.result === 'self_unsure') e.selfUnsure++;
    if (input.result === 'self_missed' || input.result === 'dont_know') e.selfMissed++;
  }

  const intervals = cfg.intervalsDays;
  let recovered = false;
  if (firstInCycle) {
    s.cycleAttempted = true;
    s.cycleOutcome = outcome as 'success' | 'unsure' | 'miss';
    if (outcome === 'success') {
      s.step = Math.min(s.step + 1, intervals.length - 1);
      s.due = new Date(now.getTime() + intervals[s.step] * DAY).toISOString();
      e.successCycles++;
      recovered = s.prevCycleMissed && input.graded && input.result === 'correct' && !input.assisted;
    } else if (outcome === 'unsure') {
      s.due = new Date(now.getTime() + cfg.unsureRetryHours * HOUR).toISOString();
    } else if (outcome === 'miss') {
      s.step = -1;
      s.due = new Date(now.getTime() + cfg.missedRetryHours * HOUR).toISOString();
    }
  } else if (outcome === 'miss') {
    // A later miss in the same cycle shortens the interval; history is kept.
    s.step = -1;
    s.cycleOutcome = 'miss';
    s.due = new Date(now.getTime() + cfg.missedRetryHours * HOUR).toISOString();
  }
  s.lastReview = now.toISOString();
  return { state: s, cycle: s.cycle, firstInCycle, recovered };
}

export function isDue(s: ReviewState | undefined, now: Date): boolean {
  return !!s && !!s.due && now.getTime() >= Date.parse(s.due);
}

export function masteryOf(s: ReviewState | undefined, cfg: SchedulerConfig = schedulerConfig): MasteryStatus {
  if (!s) return 'not_started';
  const e = s.evidence;
  const any = e.gradedCorrect + e.gradedIncorrect + e.selfKnown + e.selfUnsure + e.selfMissed;
  if (any === 0) return 'not_started';
  if (s.step >= cfg.retainedMinStep && e.gradedCorrect >= 1) return 'retained';
  if (e.successCycles >= cfg.practicingMinSuccesses && s.step >= 0) return 'practicing';
  return 'learning';
}

const ORDER: MasteryStatus[] = ['not_started', 'learning', 'practicing', 'retained'];

/** Concept status: the best status reached by any of its questions. */
export function conceptMastery(states: (ReviewState | undefined)[]): MasteryStatus {
  let best = 0;
  for (const s of states) best = Math.max(best, ORDER.indexOf(masteryOf(s)));
  return ORDER[best];
}

export const MASTERY_LABEL: Record<MasteryStatus, string> = {
  not_started: 'Not started', learning: 'Learning', practicing: 'Practicing', retained: 'Retained',
};
