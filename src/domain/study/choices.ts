import type { Question, Unit } from './types';
import { normalizeAnswer } from './grading';

/**
 * Multiple-choice practice. Questions written as multiple choice are used as they
 * are. Flashcards, short-answer and fill-in-the-blank questions with a short answer
 * become multiple choice too: the wrong choices are the answers of other questions
 * from the same unit (or, if the unit is small, the same subject), so every choice
 * comes from the player's own material. Choices are picked and ordered from the
 * question id, so a reload shows the same ones.
 */
const CONVERTIBLE = new Set(['flashcard', 'short', 'cloze']);
const WRONG_CHOICES = 3;
/** Answered by tapping (a picture, or things in order), so the quiz uses them as they are. */
const TAPPED = new Set(['locate', 'order']);

export function shortAnswer(a: string): boolean {
  const t = a.trim();
  return t.length > 0 && t.length <= 60 && t.split(/\s+/).length <= 6;
}

const hasDigit = (s: string) => /\d/.test(s);

/** Other questions whose answers can serve as wrong choices for q: same unit first, then the same subject. */
export function siblingsFor(q: Question, all: Question[], units: Unit[]): Question[] {
  const subjectOf = new Map(units.map((u) => [u.id, u.subjectId]));
  const ok = (x: Question) => x.id !== q.id && x.status === 'approved' && x.mode !== 'tf' && !TAPPED.has(x.mode) && shortAnswer(x.answer);
  const sameUnit = all.filter((x) => ok(x) && x.unitId === q.unitId);
  const subj = subjectOf.get(q.unitId);
  const sameSubject = all.filter((x) => ok(x) && x.unitId !== q.unitId && subj !== undefined && subjectOf.get(x.unitId) === subj);
  return [...sameUnit, ...sameSubject];
}

function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/**
 * What kind of answer this is. Wrong choices must be the same kind: a year only
 * gets other years, a number other numbers, a name or phrase other names or phrases.
 */
export type AnswerKind = 'year' | 'decade' | 'number' | 'date' | 'text';
const MONTHS = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i;
const YEAR = /^(?:(?:in|c\.|ca\.|circa)\s*)?(\d{1,4})(\s*(?:ad|ce|bc|bce))?$/i;
const DECADE = /^(?:the\s+)?(\d{3}0)['’]?s$/i;
const NUMBER = /^(-?[\d,]*\.?\d+)(\s*%|\s+[a-z][a-z ]{0,20})?$/i;

export function answerKind(answer: string): AnswerKind {
  const a = answer.trim();
  const y = YEAR.exec(a);
  if (y && (y[2] || (+y[1] >= 1000 && +y[1] <= 2100))) return 'year';
  if (DECADE.test(a)) return 'decade';
  if (MONTHS.test(a) && hasDigit(a)) return 'date';
  if (NUMBER.test(a)) return 'number';
  return hasDigit(a) ? 'date' : 'text'; // other answers with numbers in them (ranges, times) only match each other
}

/** Believable wrong years, decades or numbers near the answer, for when the material has too few of its own. */
function madeUpChoices(answer: string, kind: AnswerKind, rand: () => number): string[] {
  const a = answer.trim();
  const thisYear = new Date().getFullYear();
  const pick = (offsets: number[], make: (o: number) => string | null) => {
    const out: string[] = [];
    const shuffled = offsets.map((o) => ({ o, t: rand() })).sort((x, y) => x.t - y.t).map((x) => x.o);
    for (const o of shuffled) { const v = make(o); if (v && !out.includes(v)) out.push(v); }
    return out;
  };
  if (kind === 'year') {
    const m = YEAR.exec(a)!;
    const n = +m[1];
    const prefix = a.slice(0, m.index + a.indexOf(m[1]));
    return pick([-11, -8, -6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 8, 11], (o) => {
      const v = n + o;
      return v > 0 && (m[2] || v <= thisYear) ? `${prefix}${v}${m[2] ?? ''}` : null;
    });
  }
  if (kind === 'decade') {
    const n = +DECADE.exec(a)![1];
    return pick([-30, -20, -10, 10, 20, 30], (o) => (n + o > 0 && n + o <= thisYear ? a.replace(String(n), String(n + o)) : null));
  }
  if (kind === 'number') {
    const m = NUMBER.exec(a)!;
    const raw = m[1];
    const n = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(n)) return [];
    const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
    const percent = /%/.test(m[2] ?? '');
    const steps = Math.abs(n) < 10 && decimals === 0 ? [-3, -2, -1, 1, 2, 3, 4] : [-0.5, -0.25, -0.1, 0.1, 0.25, 0.5, 1];
    return pick(steps, (o) => {
      let v = Math.abs(n) < 10 && decimals === 0 ? n + o : n * (1 + o);
      v = decimals ? +v.toFixed(decimals) : Math.round(v);
      if (v === n || (n >= 0 && v < 0) || (percent && v > 100)) return null;
      const text = decimals ? v.toFixed(decimals) : raw.includes(',') ? v.toLocaleString('en-US') : String(v);
      return a.replace(raw, text);
    });
  }
  return [];
}

const yearOf = (s: string) => { const m = /(\d{3,4})/.exec(s); return m ? +m[1] : NaN; };

function wrongChoices(q: Question, siblings: Question[]): string[] {
  const taken = new Set([q.answer, ...(q.accepted ?? [])].map(normalizeAnswer));
  const kind = answerKind(q.answer);
  const seen = new Set<string>();
  const cands: { text: string; score: number; tie: number }[] = [];
  const rand = seeded(`${q.id}|w`);
  const capitalised = (s: string) => /^[A-Z]/.test(s.trim());
  for (const s of siblings) {
    const n = normalizeAnswer(s.answer);
    if (!n || taken.has(n) || seen.has(n)) continue;
    if (answerKind(s.answer) !== kind) continue; // never a year among presidents, or a name among years
    // Years from the material, but only ones near enough to be a fair guess.
    if ((kind === 'year' || kind === 'decade') && Math.abs(yearOf(s.answer) - yearOf(q.answer)) > 25) continue;
    seen.add(n);
    // Prefer choices that look like the answer: same kind of question, similar length and capitals.
    let score = 0;
    if (s.mode === q.mode) score += 2;
    // Training Ground: capitals with capitals, symbols with symbols.
    if (q.figure && s.figure?.packId === q.figure.packId) score += s.figure.templateId === q.figure.templateId ? 6 : -6;
    if (capitalised(s.answer) === capitalised(q.answer)) score += 2;
    if (Math.abs(s.answer.length - q.answer.length) <= Math.max(6, q.answer.length / 2)) score += 1;
    if (s.unitId === q.unitId) score += 1;
    cands.push({ text: s.answer.trim(), score, tie: rand() });
  }
  const out = cands.sort((a, b) => b.score - a.score || a.tie - b.tie).slice(0, WRONG_CHOICES).map((c) => c.text);
  // Too few years or numbers in the material: make up nearby ones.
  for (const made of madeUpChoices(q.answer, kind, rand)) {
    if (out.length >= WRONG_CHOICES) break;
    const n = normalizeAnswer(made);
    if (!taken.has(n) && !out.some((o) => normalizeAnswer(o) === n)) out.push(made);
  }
  return out;
}

export function canBeChoice(q: Question, siblings: Question[]): boolean {
  if (q.mode === 'mcq') return (q.choices?.length ?? 0) >= 2;
  if (TAPPED.has(q.mode)) return true;
  if (!CONVERTIBLE.has(q.mode) || q.answerRule || !shortAnswer(q.answer)) return false;
  return wrongChoices(q, siblings).length >= WRONG_CHOICES;
}

/** The question as multiple choice, or null if it can't be one. */
export function asChoiceQuestion(q: Question, siblings: Question[]): Question | null {
  if (q.mode === 'mcq' || TAPPED.has(q.mode)) return canBeChoice(q, siblings) ? q : null;
  if (!canBeChoice(q, siblings)) return null;
  const choices = [q.answer.trim(), ...wrongChoices(q, siblings)];
  const rand = seeded(`${q.id}|o`);
  for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
  // A flashcard's front may be just a term; ask for the match.
  return { ...q, mode: 'mcq', choices, accepted: undefined };
}
