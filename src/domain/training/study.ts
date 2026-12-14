import type { Concept, Question } from '../study/types';
import type { PackTemplate, TrainingPack } from './types';
import { itemOf, packQuestions, type PackQuestion } from './index';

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
  if (pq.kind === 'locate') return { ...base, mode: 'locate', answer: pq.answer, answerLabel: pq.answerLabel };
  if (pq.choices) return { ...base, mode: 'mcq', answer: pq.answer, choices: pq.choices };
  if (pq.math) return { ...base, mode: 'short', answer: pq.answer, accepted: pq.accepted.length ? pq.accepted : undefined, answerRule: { kind: 'math' } };
  if (pq.tolerance !== undefined && Number.isFinite(Number(pq.answer))) {
    return { ...base, mode: 'short', answer: pq.answer, answerRule: { kind: 'numeric', value: Number(pq.answer), tolerance: pq.tolerance } };
  }
  return { ...base, mode: 'short', answer: pq.answer, accepted: pq.accepted.length ? pq.accepted : undefined, hint: pq.caseSensitive ? 'Watch the capital letters.' : undefined };
}

/** The same items always start in the same mixed-up order (never the right one). */
function mixedUp(keys: string[], seed: string): string[] {
  let h = 2166136261;
  const rand = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out = [...keys];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.every((k, i) => k === keys[i]) ? [...out.slice(1), out[0]] : out;
}

/** An order puzzle as study questions: 4 to 7 things each, and every thing in the pack is used once. */
export function orderQuestions(pack: TrainingPack, t: PackTemplate, unitId: string, conceptId: string, ts: string): Question[] {
  const keys = (t.keys ?? pack.items.map((i) => i.key)).filter((k) => itemOf(pack, k));
  if (t.kind !== 'order' || keys.length < 2) return [];
  const sets = Math.max(1, Math.floor(keys.length / 4));
  return Array.from({ length: sets }, (_, n) => {
    const right = keys.filter((_k, i) => i % sets === n);
    const id = `tg-${pack.id}-${t.id}-set${n + 1}-${unitId}`;
    return {
      id, unitId, conceptIds: [conceptId], mode: 'order' as const, prompt: t.prompt, answer: right.join('>'), answerLabel: right.map((k) => itemOf(pack, k)!.label).join(' → '),
      choices: mixedUp(right, id), figure: { packId: pack.id, itemKey: right[0], templateId: t.id, highlight: false },
      sourceRefs: [], status: 'approved' as const, revision: 1, origin: { kind: 'manual' as const, provider: 'training-ground' }, difficulty: 2 as const, createdAt: ts, updatedAt: ts,
    };
  });
}

/** Put-in-order templates: not in the picker, always added with the pack. */
export const orderTemplateIds = (pack: TrainingPack): string[] => pack.templates.filter((t) => t.kind === 'order').map((t) => t.id);

export function studySet(pack: TrainingPack, templateIds: string[], keys: string[] | undefined, unitId: string, ts: string): { concepts: Concept[]; questions: Question[] } {
  const concepts: Concept[] = [];
  const questions: Question[] = [];
  for (const t of pack.templates.filter((x) => templateIds.includes(x.id))) {
    const conceptId = `con-tg-${unitId}-${pack.id}-${t.id}`;
    const qs = t.kind === 'order' ? orderQuestions(pack, t, unitId, conceptId, ts) : packQuestions(pack, [t.id], keys).map((pq) => toStudyQuestion(pq, unitId, conceptId, ts));
    if (!qs.length) continue;
    concepts.push({ id: conceptId, unitId, title: `${pack.title}: ${t.title}`, createdAt: ts });
    questions.push(...qs);
  }
  return { concepts, questions };
}
