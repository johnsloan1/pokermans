import type { DB } from './storage/db';
import { nowIso } from './storage/db';
import { reviseQuestion } from './storage/repo';
import type { KeyAnswer } from './ai/provider';
import { normalizeAnswer } from '../domain/study/grading';
import type { Question, ReviewState, Unit } from '../domain/study/types';
import type { Source, SourcePage } from '../domain/sources/types';

/**
 * Answer keys that arrive after a review was already answered. Questions whose
 * answer came from the notes or from general knowledge are "open": a teacher's
 * key settles them.
 */

/** Everything in the same subject as this unit. */
export async function subjectMaterial(db: DB, unitId: string): Promise<{ subjectName: string; unitIds: Set<string>; pages: SourcePage[]; questions: Question[] }> {
  const units = (await db.getAll('units')) as Unit[];
  const unit = units.find((u) => u.id === unitId);
  const unitIds = new Set(unit ? units.filter((u) => u.subjectId === unit.subjectId).map((u) => u.id) : [unitId]);
  const subjectName = unit ? ((await db.get('subjects', unit.subjectId)) as { name: string } | undefined)?.name ?? '' : '';
  const sources = new Set(((await db.getAll('sources')) as Source[]).filter((s) => unitIds.has(s.unitId)).map((s) => s.id));
  const pages = ((await db.getAll('pages')) as SourcePage[]).filter((p) => sources.has(p.sourceId));
  const questions = ((await db.getAll('questions')) as Question[]).filter((q) => unitIds.has(q.unitId));
  return { subjectName, unitIds, pages, questions };
}

/** Questions a key could settle: not the teacher's own answer yet, and never edited by the player. */
export const isOpen = (q: Question) => (q.answerBasis === 'general' || q.answerBasis === 'notes') && q.status !== 'archived' && q.revision === 1;

const asAnswer = (q: Question, given: string): string | null => {
  if (q.mode === 'mcq') return q.choices?.find((c) => normalizeAnswer(c) === normalizeAnswer(given)) ?? null;
  if (q.mode === 'tf') { const a = normalizeAnswer(given); return a === 'true' || a === 'false' ? a : null; }
  return given.trim() || null;
};
const same = (q: Question, a: string) => [q.answer, ...(q.accepted ?? [])].some((x) => normalizeAnswer(x) === normalizeAnswer(a));

/**
 * Uses a key's answers. Same answer: the question is now marked as from the key
 * (and goes into play if it was set aside as uncertain). Different: the answer is
 * corrected, the old version is archived, and the question comes up for review
 * again soon, because the player may have learned the old answer.
 */
export async function applyKeyAnswers(db: DB, answers: KeyAnswer[]): Promise<{ confirmed: number; corrected: number }> {
  let confirmed = 0, corrected = 0;
  for (const k of answers) {
    const q = (await db.get('questions', k.id)) as Question | undefined;
    const page = (await db.get('pages', k.pageId)) as SourcePage | undefined;
    if (!q || !isOpen(q) || !page) continue;
    const answer = asAnswer(q, k.answer);
    if (answer === null) continue; // not one of the choices: leave it alone
    const sourceRefs = [{ sourceId: page.sourceId, pageId: page.id }, ...q.sourceRefs.filter((r) => r.pageId !== page.id)];
    const setAside = q.status === 'flagged' && q.hint?.startsWith('Flagged automatically');
    const settled = { answerBasis: 'key' as const, sourceRefs, status: setAside ? 'approved' as const : q.status, hint: setAside ? undefined : q.hint };
    if (same(q, answer)) {
      await db.put('questions', { ...q, ...settled, updatedAt: nowIso() });
      confirmed++;
      continue;
    }
    const long = (q.mode === 'short' || q.mode === 'cloze') && answer.split(/\s+/).length > 3;
    const next = await reviseQuestion(db, q, {
      ...settled, answer, accepted: k.accepted.length ? k.accepted : undefined, mode: long ? 'flashcard' : q.mode,
      rationale: 'Corrected from your answer key.',
    });
    // An unapproved one is edited in place; count the correction as a revision either way.
    if (next.revision === q.revision) await db.put('questions', { ...next, revision: q.revision + 1 });
    const st = (await db.get('reviewStates', q.id)) as ReviewState | undefined;
    if (st) await db.put('reviewStates', { ...st, step: -1, due: nowIso() });
    corrected++;
  }
  return { confirmed, corrected };
}
