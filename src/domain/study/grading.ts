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

/** One number from a typed answer: 3, -2.5, .75, 3/4, -1/2 or 2 1/4. */
function mathNumber(s: string): number | null {
  const t = s.trim();
  let m = t.match(/^(-?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (m) return (m[1] ? -1 : 1) * (Number(m[2]) + Number(m[3]) / Number(m[4]));
  m = t.match(/^(-?\d*\.?\d+)\s*\/\s*(-?\d*\.?\d+)$/);
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return Number(t);
}
/** A typed math answer as a list of values ("(3, -2)" → [3, -2]), or null if it isn't one. */
export function mathValues(s: string): number[] | null {
  const t = s.normalize('NFKC').replace(/[−–—]/g, '-').replace(/[()[\]{}]/g, '').replace(/^\s*[a-z]\s*=\s*/i, '').trim();
  if (!t) return null;
  const out = t.split(/\s*[,;]\s*/).map(mathNumber);
  return out.every((n) => n !== null) ? (out as number[]) : null;
}
/** Math grading: equal values count (3/4 = 0.75, "(3,-2)" = "3, -2"); words like "undefined" are compared as text. */
export function mathEqual(expected: string[], response: string): boolean {
  const got = mathValues(response);
  for (const e of expected) {
    const want = mathValues(e);
    if (want && got) { if (want.length === got.length && want.every((w, i) => Math.abs(w - got[i]) < 1e-9)) return true; }
    else if (!want && normalizeAnswer(e) === normalizeAnswer(response) && normalizeAnswer(response)) return true;
  }
  return false;
}

/** Typing mistakes (letters added, missed, swapped or wrong) between two strings. */
export function typoDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** How many typing mistakes an answer of this length forgives: none for short words, more for long ones. */
export function typoAllowance(answer: string): number {
  const n = answer.replace(/[\s'-]/g, '').length;
  return n <= 4 ? 0 : n <= 8 ? 1 : n <= 14 ? 2 : 3;
}

/**
 * Is the response a misspelling of the expected answer? Never for answers with
 * numbers, and never when the response is (or is closer to) another answer from the
 * same material: "meiosis" is a different word from "mitosis", not a typo.
 */
export function isTypoOf(response: string, expected: string, otherAnswers: string[] = []): boolean {
  const r = normalizeAnswer(response).replace(/[^\p{L}\p{N}' -]/gu, '');
  const e = normalizeAnswer(expected).replace(/[^\p{L}\p{N}' -]/gu, '');
  if (!r || !e || /\d/.test(e)) return false;
  if (r === e) return true;
  if (r[0] !== e[0]) return false; // first letters are almost always right
  const dist = typoDistance(r, e);
  if (dist > typoAllowance(e)) return false;
  for (const o of otherAnswers) {
    const n = normalizeAnswer(o);
    if (!n || n === e) continue;
    if (n === r || typoDistance(r, n) < dist) return false;
  }
  return true;
}

export interface GradeDetail { outcome: GradeOutcome; /** Right, but misspelled. */ spelling: boolean }

/** Like grade(), but forgives small spelling mistakes in typed answers and says when it did. */
export function gradeDetail(q: Question, response: string, otherAnswers: string[] = []): GradeDetail {
  const outcome = grade(q, response);
  if (outcome !== 'incorrect' || (q.mode !== 'short' && q.mode !== 'cloze') || q.answerRule) return { outcome, spelling: false };
  const variants = [q.answer, ...(q.accepted ?? [])];
  if (variants.some((v) => isTypoOf(response, v, otherAnswers))) return { outcome: 'correct', spelling: true };
  // A few words ("Ishamael and Moridin"): the key words in any order, each with a typo allowed.
  for (const v of variants) {
    const m = keyWordsMatch(response, v, otherAnswers);
    if (m) return { outcome: 'correct', spelling: m === 'typo' };
  }
  return { outcome, spelling: false };
}

const LINK_WORDS = new Set(['and', 'or', 'the', 'a', 'an', 'of', 'in', 'on', 'to', '&']);
const keyWords = (s: string) => normalizeAnswer(s).split(/[\s,/]+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((w) => w && !LINK_WORDS.has(w));

function keyWordsMatch(response: string, expected: string, others: string[]): false | 'exact' | 'typo' {
  const want = keyWords(expected);
  if (want.length < 2 || want.length > 4) return false;
  const got = keyWords(response);
  if (got.length !== want.length) return false;
  let typo = false;
  const left = [...got];
  for (const w of want) {
    let i = left.indexOf(w);
    if (i < 0) { i = left.findIndex((g) => isTypoOf(g, w, others)); if (i >= 0) typo = true; }
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return typo ? 'typo' : 'exact';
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
    case 'locate':
    case 'order': return response.trim() === q.answer ? 'correct' : 'incorrect';
    case 'short':
    case 'cloze': {
      if (q.answerRule?.kind === 'numeric') return gradeNumeric(q.answerRule, response);
      if (q.answerRule?.kind === 'math') return mathEqual([q.answer, ...(q.accepted ?? [])], response) ? 'correct' : 'incorrect';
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
  if (q.mode === 'locate' && !q.figure) p.push({ field: 'figure', message: 'A click-the-picture question needs a picture' });
  if (q.mode === 'order' && (q.choices?.length ?? 0) < 2) p.push({ field: 'choices', message: 'A put-in-order question needs at least two things to order' });
  if (!['flashcard', 'mcq', 'tf', 'short', 'cloze', 'locate', 'order'].includes(q.mode ?? '')) p.push({ field: 'mode', message: 'Unknown mode' });
  return p;
}

export const QUIZ_MODES = new Set(['mcq', 'tf', 'short', 'cloze', 'locate', 'order']);
