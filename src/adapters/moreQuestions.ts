import type { DB } from './storage/db';
import { uid } from './storage/db';
import type { AiProvider, MoreOutput } from './ai/provider';
import type { Question, QuestionMode, Subject, Unit } from '../domain/study/types';
import { normalizeAnswer, validateQuestion } from '../domain/study/grading';

/**
 * More questions for a unit: Claude asks what the unit already covers in other
 * ways (the other way round, as a different type, one fact at a time). The new
 * questions go straight into play, linked to the question they came from
 * (`moreFrom`) and sharing its concepts and source. A question that has already
 * had extras written is only used again when the player asks for even more.
 */
export const MORE_PROMPT_VERSION = 'claude-more-1';
const MAX_BASE = 120;
const MAX_HAVE = 300;
const MODES: QuestionMode[] = ['flashcard', 'mcq', 'tf', 'cloze', 'short'];
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Questions that can be asked another way: written ones, not pictures or put-in-order. */
const usable = (q: Question) => q.status === 'approved' && !q.figure && MODES.includes(q.mode) && !q.answerRule;

export function moreBase(questions: Question[], unitId: string, again: boolean): Question[] {
  const inUnit = questions.filter((q) => q.unitId === unitId && usable(q));
  const done = new Set(inUnit.map((q) => q.moreFrom).filter(Boolean));
  const originals = inUnit.filter((q) => !q.moreFrom);
  // First time: every question without extras yet. Asking again: all of them.
  return (again ? originals : originals.filter((q) => !done.has(q.id))).slice(0, MAX_BASE);
}

/** Turns Claude's answer into questions that pass the same checks as any other. */
export function toQuestions(out: MoreOutput[], base: Question[], existing: Question[], provider: string, now: string): Question[] {
  const seen = new Set(existing.filter((q) => q.status !== 'archived').map((q) => normalizeAnswer(q.prompt)));
  const made: Question[] = [];
  for (const o of out) {
    const from = base[o.basedOn - 1];
    if (!from || !MODES.includes(o.mode as QuestionMode)) continue;
    // Typed answers must be short enough to recall exactly; longer ones become self-marked flashcards.
    const mode = ((o.mode === 'short' || o.mode === 'cloze') && words(o.answer) > 3 ? 'flashcard' : o.mode) as QuestionMode;
    const answer = mode === 'tf' ? o.answer.trim().toLowerCase() : o.answer.trim();
    const key = normalizeAnswer(o.prompt);
    if (!key || seen.has(key)) continue;
    const q: Question = {
      id: uid('q-'), unitId: from.unitId, conceptIds: from.conceptIds, mode, prompt: o.prompt.trim(), answer,
      accepted: mode !== 'mcq' && o.accepted.length ? o.accepted : undefined,
      choices: mode === 'mcq' ? o.choices : undefined,
      rationale: o.rationale || undefined,
      difficulty: ([1, 2, 3].includes(o.difficulty) ? o.difficulty : 1) as 1 | 2 | 3,
      answerBasis: from.answerBasis,
      sourceRefs: from.sourceRefs,
      status: 'approved', revision: 1,
      origin: { kind: 'ai', provider, promptVersion: MORE_PROMPT_VERSION, confidence: 0.85 },
      moreFrom: from.id, createdAt: now, updatedAt: now,
    };
    if (mode === 'tf' && answer !== 'true' && answer !== 'false') continue;
    if (validateQuestion(q).length) continue;
    seen.add(key);
    made.push(q);
  }
  return made;
}

export interface MoreResult { added: number; asked: number }

export async function addMoreQuestions(db: DB, writer: AiProvider, unitId: string, o: { again?: boolean; signal?: AbortSignal; now?: () => Date } = {}): Promise<MoreResult> {
  if (!writer.moreQuestions) throw new Error('This question writer cannot make more questions.');
  const unit = (await db.get('units', unitId)) as Unit | undefined;
  if (!unit) throw new Error('This unit no longer exists.');
  const subject = (await db.get('subjects', unit.subjectId)) as Subject | undefined;
  const all = (await db.getAll('questions')) as Question[];
  const base = moreBase(all, unitId, !!o.again);
  if (!base.length) return { added: 0, asked: 0 };
  const baseIds = new Set(base.map((q) => q.id));
  const have = all.filter((q) => q.unitId === unitId && q.status !== 'archived' && !baseIds.has(q.id)).map((q) => q.prompt).slice(0, MAX_HAVE);
  const out = await writer.moreQuestions({
    subjectName: subject?.name ?? '', unitName: unit.name,
    questions: base.map((q) => ({ mode: q.mode, prompt: q.prompt, answer: q.answerLabel ?? q.answer })), have,
  }, o.signal);
  const made = toQuestions(out, base, all.filter((q) => q.unitId === unitId), writer.id, (o.now?.() ?? new Date()).toISOString());
  if (made.length) {
    const tx = db.transaction('questions', 'readwrite');
    for (const q of made) await tx.store.put(q);
    await tx.done;
  }
  return { added: made.length, asked: base.length };
}
