import type { Question } from './types';

export type GradeOutcome = 'correct' | 'incorrect' | 'needs_self_check';

/** Lowercase, trim, collapse spaces, drop surrounding punctuation and a leading article. */
export function normalizeAnswer(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[\s"'.,;:!?()-]+|[\s"'.,;:!?()-]+$/g, '')
    .replace(/^(the|a|an) /, '');
}

const TRUE_WORDS = new Set(['true', 't', 'yes']);
const FALSE_WORDS = new Set(['false', 'f', 'no']);

export function gradeTrueFalse(q: Question, response: string): GradeOutcome {
  const expected = normalizeAnswer(q.answer);
  const r = normalizeAnswer(response);
  const want = TRUE_WORDS.has(expected) ? true : FALSE_WORDS.has(expected) ? false : null;
  const got = TRUE_WORDS.has(r) ? true : FALSE_WORDS.has(r) ? false : null;
  if (want === null || got === null) return 'incorrect';
  return want === got ? 'correct' : 'incorrect';
}

export function gradeMcq(q: Question, response: string): GradeOutcome {
  return normalizeAnswer(response) === normalizeAnswer(q.answer) ? 'correct' : 'incorrect';
}

export function gradeNumeric(rule: { value: number; tolerance: number; unit?: string }, response: string): GradeOutcome {
  const m = response.trim().replace(/,/g, '').match(/^(-?\d+(?:\.\d+)?(?:e-?\d+)?)\s*(.*)$/i);
  if (!m) return 'incorrect';
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return 'incorrect';
  const unit = m[2].trim();
  if (rule.unit && unit && normalizeAnswer(unit) !== normalizeAnswer(rule.unit)) return 'incorrect';
  return Math.abs(n - rule.value) <= rule.tolerance ? 'correct' : 'incorrect';
}

/**
 * Deterministic grading for simple answers. Short answers are compared after
 * normalisation against the answer and accepted variants. Long expected answers
 * (sentences) are never exact-string graded: they return needs_self_check.
 */
export function grade(q: Question, response: string): GradeOutcome {
  switch (q.mode) {
    case 'mcq': return gradeMcq(q, response);
    case 'tf': return gradeTrueFalse(q, response);
    case 'short':
    case 'cloze': {
      if (q.answerRule?.kind === 'numeric') return gradeNumeric(q.answerRule, response);
      const r = normalizeAnswer(response);
      if (!r) return 'incorrect';
      const variants = [q.answer, ...(q.accepted ?? [])].map(normalizeAnswer);
      if (variants.includes(r)) return 'correct';
      if (normalizeAnswer(q.answer).split(' ').length > 4 && !(q.accepted?.length)) return 'needs_self_check';
      return 'incorrect';
    }
    default:
      return 'needs_self_check';
  }
}

export interface QuestionProblem { field: string; message: string }

/** Structural validation: necessary but does not prove factual accuracy. */
export function validateQuestion(q: Partial<Question>): QuestionProblem[] {
  const p: QuestionProblem[] = [];
  if (!q.prompt?.trim()) p.push({ field: 'prompt', message: 'Prompt is empty' });
  if (!q.answer?.trim() && q.mode !== 'mcq') p.push({ field: 'answer', message: 'Answer is empty' });
  if (q.mode === 'mcq') {
    const choices = q.choices ?? [];
    if (choices.length < 2) p.push({ field: 'choices', message: 'Need at least two choices' });
    const norm = choices.map(normalizeAnswer);
    if (new Set(norm).size !== norm.length) p.push({ field: 'choices', message: 'Duplicate choices' });
    const hits = norm.filter((c) => c === normalizeAnswer(q.answer ?? '')).length;
    if (hits !== 1) p.push({ field: 'choices', message: `The correct answer must appear exactly once among the choices (found ${hits})` });
  }
  if (q.mode === 'tf') {
    const a = normalizeAnswer(q.answer ?? '');
    if (!TRUE_WORDS.has(a) && !FALSE_WORDS.has(a)) p.push({ field: 'answer', message: 'True/false answer must be true or false' });
  }
  if (q.mode === 'cloze' && !/_{2,}/.test(q.prompt ?? '')) p.push({ field: 'prompt', message: 'Cloze prompt needs a blank (____)' });
  if (!['flashcard', 'mcq', 'tf', 'short', 'cloze'].includes(q.mode ?? '')) p.push({ field: 'mode', message: 'Unknown mode' });
  return p;
}

export const QUIZ_MODES = new Set(['mcq', 'tf', 'short', 'cloze']);
