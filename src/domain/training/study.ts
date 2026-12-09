import type { Concept, Question } from '../study/types';
import type { TrainingPack } from './types';
import { packQuestions, type PackQuestion } from './index';

/**
 * Turns Training Ground questions into ordinary study questions for a unit, so
 * they show up in Flashcards, Practice Tests and Adaptive review with the usual
 * rewards and review schedule. Each keeps its picture (Question.figure).
 */
export function toStudyQuestion(pq: PackQuestion, unitId: string, conceptId: string, ts: string): Question {
  const base = {
    id: `${pq.id}-${unitId}`, unitId, conceptIds: [conceptId], prompt: pq.prompt, rationale: pq.rationale, figure: pq.figure,
    sourceRefs: [], status: 'approved' as const, revision: 1, origin: { kind: 'manual' as const, provider: 'training-ground' }, difficulty: 1 as const, createdAt: ts, updatedAt: ts,
  };
  if (pq.kind === 'locate') return { ...base, mode: 'locate', answer: pq.answer };
  if (pq.choices) return { ...base, mode: 'mcq', answer: pq.answer, choices: pq.choices };
  if (pq.math) return { ...base, mode: 'short', answer: pq.answer, accepted: pq.accepted.length ? pq.accepted : undefined, answerRule: { kind: 'math' } };
  if (pq.tolerance !== undefined && Number.isFinite(Number(pq.answer))) {
    return { ...base, mode: 'short', answer: pq.answer, answerRule: { kind: 'numeric', value: Number(pq.answer), tolerance: pq.tolerance } };
  }
  return { ...base, mode: 'short', answer: pq.answer, accepted: pq.accepted.length ? pq.accepted : undefined, hint: pq.caseSensitive ? 'Watch the capital letters.' : undefined };
}

export function studySet(pack: TrainingPack, templateIds: string[], keys: string[] | undefined, unitId: string, ts: string): { concepts: Concept[]; questions: Question[] } {
  const concepts: Concept[] = [];
  const questions: Question[] = [];
  for (const t of pack.templates.filter((x) => templateIds.includes(x.id))) {
    const conceptId = `con-tg-${unitId}-${pack.id}-${t.id}`;
    const qs = packQuestions(pack, [t.id], keys).map((pq) => toStudyQuestion(pq, unitId, conceptId, ts));
    if (!qs.length) continue;
    concepts.push({ id: conceptId, unitId, title: `${pack.title}: ${t.title}`, createdAt: ts });
    questions.push(...qs);
  }
  return { concepts, questions };
}
