import type { QuestionFigure } from '../training/types';

/**
 * locate: click the answer on a Training Ground picture (the answer is the item key).
 * order: tap the choices (item keys) in order; the answer is the keys joined with ">".
 */
export type QuestionMode = 'flashcard' | 'mcq' | 'tf' | 'short' | 'cloze' | 'locate' | 'order';
export type QuestionStatus = 'draft' | 'approved' | 'flagged' | 'archived';

export interface SourceRef {
  sourceId: string;
  pageId: string;
  excerpt?: string;
}

export interface NumericRule {
  kind: 'numeric';
  value: number;
  tolerance: number;
  unit?: string;
}

/** Math answers: numbers, fractions, mixed numbers and coordinate pairs are compared by value (−2 is not 2; 3/4 is 0.75). */
export interface MathRule { kind: 'math' }

/**
 * Where the answer to a question from a review or practice test came from:
 * page = written on the page itself, key = an answer key (added later or with it),
 * notes = found elsewhere in the player's material, general = standard course
 * knowledge, not in the material (always labelled when the answer is shown).
 */
export type AnswerBasis = 'page' | 'key' | 'notes' | 'general';

export interface Question {
  id: string;
  unitId: string;
  conceptIds: string[];
  mode: QuestionMode;
  prompt: string;
  answer: string;
  /** The answer in words, when `answer` is made of item keys (locate, order). */
  answerLabel?: string;
  accepted?: string[];
  answerRule?: NumericRule | MathRule;
  choices?: string[];
  /** A Training Ground picture shown with the question. */
  figure?: QuestionFigure;
  rationale?: string;
  answerBasis?: AnswerBasis;
  /** The review it was on and its number there, so an answer key can be matched to it. */
  review?: { title: string; number: string };
  /** Page whose picture (a graph, a drawing) is needed to answer. */
  pagePicture?: string;
  hint?: string;
  difficulty?: 1 | 2 | 3;
  sourceRefs: SourceRef[];
  status: QuestionStatus;
  revision: number;
  origin: { kind: 'manual' | 'demo' | 'import' | 'mock-ai' | 'ai'; provider?: string; promptVersion?: string; jobId?: string; confidence?: number };
  /** Older revision this one replaces (history is kept). */
  supersedes?: string;
  /** Written by Claude as another way to ask this question (its id). */
  moreFrom?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Subject { id: string; name: string; archived?: boolean; demo?: boolean; /** YYYY-MM-DD */ midtermDate?: string; /** YYYY-MM-DD */ finalDate?: string; createdAt: string; updatedAt: string }
export interface Unit { id: string; subjectId: string; name: string; /** This unit's test (YYYY-MM-DD). */ examDate?: string; /** Per-unit choice for the subject's midterm/final; unset = the default rule in exams.ts. */ exams?: { midterm?: boolean; final?: boolean }; /** Training Ground packs the player took out of this unit: uploads don't add them again. */ packsOff?: string[]; archived?: boolean; demo?: boolean; createdAt: string; updatedAt: string }
export interface Concept { id: string; unitId: string; title: string; objectives?: string[]; evidenceRefs?: SourceRef[]; createdAt: string }

/**
 * - flashcards: front and back, rate yourself.
 * - quiz: multiple choice only (fill-ins and short cards become multiple choice; see choices.ts).
 * - test: Practice Test, every gradable type (multiple choice, true/false, fill-in, short answer).
 * - review: adaptive review.
 * - choice: older name for the multiple-choice quiz; old sessions still open as a quiz.
 */
export type Activity = 'flashcards' | 'quiz' | 'test' | 'review' | 'choice';
export const ACTIVITY_LABEL: Record<Activity, string> = { flashcards: 'Flashcards', quiz: 'Quiz', choice: 'Quiz', test: 'Practice Test', review: 'Adaptive review' };
/** Multiple-choice quiz (including old 'choice' sessions). */
export const isChoiceQuiz = (a: Activity) => a === 'quiz' || a === 'choice';
export type Rating = 'known' | 'unsure' | 'missed';
export type AttemptResult = 'correct' | 'incorrect' | 'skipped' | 'self_known' | 'self_unsure' | 'self_missed' | 'dont_know';

export interface Attempt {
  id: string;
  sessionId: string;
  questionId: string;
  questionRevision: number;
  promptSnapshot: string;
  response: string;
  result: AttemptResult;
  gradingOrigin: 'deterministic' | 'self' | 'learner_override' | 'none';
  assisted: boolean;
  /** Review cycle the attempt belongs to (reward key component). */
  cycle: number;
  /** True if this was the first graded attempt in its cycle. */
  firstInCycle: boolean;
  overriddenFrom?: AttemptResult;
  ts: string;
}

export interface ReviewState {
  questionId: string;
  conceptIds: string[];
  cycle: number;
  /** Has this cycle already had a graded or rated attempt? */
  cycleAttempted: boolean;
  /** Result of the first graded attempt in the current cycle. */
  cycleOutcome?: 'success' | 'miss' | 'unsure';
  /** Did the previous cycle end in a miss? (recovery bonus eligibility) */
  prevCycleMissed: boolean;
  step: number; // index into intervals; -1 = none yet
  due: string | null;
  lastReview: string | null;
  evidence: {
    gradedCorrect: number;
    gradedIncorrect: number;
    selfKnown: number;
    selfUnsure: number;
    selfMissed: number;
    assisted: number;
    skipped: number;
    successCycles: number;
  };
  algorithmVersion: string;
}

export type MasteryStatus = 'not_started' | 'learning' | 'practicing' | 'retained';

export interface SessionSelection {
  kind: 'units' | 'subject' | 'exam' | 'all' | 'due' | 'missed' | 'new' | 'custom';
  unitIds?: string[];
  subjectId?: string;
  /** kind 'exam': which of the subject's exams. */
  exam?: 'midterm' | 'final';
  /** kind 'exam': also include units whose own test hasn't happened yet. */
  includeUpcoming?: boolean;
  /** Quiz and adaptive review: also use typed short-answer questions (left out by default). */
  includeShort?: boolean;
  questionIds?: string[];
}

export interface StudySession {
  id: string;
  activity: Activity;
  selection: SessionSelection;
  /** null = open-ended */
  length: number | null;
  feedback: 'immediate' | 'end';
  questionIds: string[];
  cursor: number;
  /** Items re-queued within the session (missed/unsure), practice only. */
  requeue: string[];
  status: 'active' | 'ended' | 'completed';
  rewardsRulesVersion: string;
  startedAt: string;
  endedAt?: string;
  /** The quick 5-card round every upload starts with (its results offer more cards from the same unit). */
  firstRound?: boolean;
  /** A Training Ground practice set for this pack (earns its completion bonuses). */
  trainingPackId?: string;
}
