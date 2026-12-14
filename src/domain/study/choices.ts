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

function wrongChoices(q: Question, siblings: Question[]): string[] {
  const taken = new Set([q.answer, ...(q.accepted ?? [])].map(normalizeAnswer));
  const seen = new Set<string>();
  const cands: { text: string; score: number; tie: number }[] = [];
  const rand = seeded(`${q.id}|w`);
  for (const s of siblings) {
    const n = normalizeAnswer(s.answer);
    if (!n || taken.has(n) || seen.has(n)) continue;
    seen.add(n);
    // Prefer choices that look like the answer: same kind of question, numbers with numbers, similar length.
    let score = 0;
    if (s.mode === q.mode) score += 2;
    // Training Ground: capitals with capitals, symbols with symbols.
    if (q.figure && s.figure?.packId === q.figure.packId) score += s.figure.templateId === q.figure.templateId ? 6 : -6;
    if (hasDigit(s.answer) === hasDigit(q.answer)) score += 2;
    if (Math.abs(s.answer.length - q.answer.length) <= Math.max(6, q.answer.length / 2)) score += 1;
    if (s.unitId === q.unitId) score += 1;
    cands.push({ text: s.answer.trim(), score, tie: rand() });
  }
  return cands.sort((a, b) => b.score - a.score || a.tie - b.tie).slice(0, WRONG_CHOICES).map((c) => c.text);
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
