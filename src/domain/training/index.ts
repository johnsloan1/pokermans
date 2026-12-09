import type { PackItem, PackTemplate, QuestionFigure, TrainingPack } from './types';
import { periodicTable } from './packs/periodicTable';
import { animalCell } from './packs/animalCell';
import { usStates } from './packs/usStates';
import { normalizeAnswer } from '../study/grading';

export type { TrainingPack, PackItem, PackTemplate, QuestionFigure } from './types';

/** Every Training Ground pack. Ids never change: saved questions point at them. */
export const TRAINING_PACKS: TrainingPack[] = [usStates, periodicTable, animalCell];

export const packById = (id: string) => TRAINING_PACKS.find((p) => p.id === id);
export const itemOf = (pack: TrainingPack, key: string) => pack.items.find((i) => i.key === key);

/** The template's prompt for this item, or null if the item lacks a fact it needs. */
export function fillPrompt(t: PackTemplate, item: PackItem): string | null {
  let missing = false;
  const out = t.prompt.replace(/\{(label|facts\.(\w+))\}/g, (_m, _all, fact?: string) => {
    if (!fact) return item.label;
    const v = item.facts?.[fact];
    if (!v) missing = true;
    return v ?? '';
  });
  if (t.fact && !item.facts?.[t.fact]) return null;
  return missing ? null : out;
}

export interface PackQuestion {
  /** Stable for the same pack, template and item. */
  id: string;
  prompt: string;
  /** locate: the item key the player must click. Otherwise the answer text. */
  answer: string;
  accepted: string[];
  choices?: string[];
  tolerance?: number;
  caseSensitive?: boolean;
  kind: PackTemplate['kind'];
  figure: QuestionFigure;
  rationale: string;
}

/** One question for an item, or null if this template doesn't fit it. */
export function packQuestion(pack: TrainingPack, t: PackTemplate, item: PackItem): PackQuestion | null {
  const prompt = fillPrompt(t, item);
  if (prompt === null) return null;
  const answer = t.kind === 'locate' ? item.key : t.kind === 'name' ? item.label : item.facts![t.fact!];
  const alt = t.kind === 'name' ? item.aliases ?? [] : t.kind === 'fact' ? (item.facts?.[`${t.fact}Alt`]?.split('|') ?? []) : [];
  return {
    id: `tg-${pack.id}-${t.id}-${item.key}`,
    prompt, answer, accepted: alt, choices: t.choices, tolerance: t.tolerance, caseSensitive: t.caseSensitive, kind: t.kind,
    figure: { packId: pack.id, itemKey: item.key, templateId: t.id, highlight: !!t.highlight },
    rationale: item.blurb ?? item.label,
  };
}

export function packQuestions(pack: TrainingPack, templateIds: string[], keys?: string[]): PackQuestion[] {
  const items = keys ? pack.items.filter((i) => keys.includes(i.key)) : pack.items;
  const out: PackQuestion[] = [];
  for (const t of pack.templates.filter((x) => templateIds.includes(x.id))) {
    for (const it of items) { const q = packQuestion(pack, t, it); if (q) out.push(q); }
  }
  return out;
}

/** Grades a typed or picked answer (locate answers are compared by key). */
export function gradePackAnswer(q: Pick<PackQuestion, 'kind' | 'answer' | 'accepted' | 'tolerance' | 'caseSensitive'>, response: string): boolean {
  if (q.kind === 'locate') return response === q.answer;
  // Chemical symbols: capital letters matter (Co is cobalt, CO is not an element).
  if (q.caseSensitive) return [q.answer, ...q.accepted].includes(response.trim());
  if (q.tolerance !== undefined) {
    const want = Number(q.answer);
    const got = Number(response.replace(/[^\d.\-]/g, ''));
    if (Number.isFinite(want) && response.trim() && Number.isFinite(got)) return Math.abs(got - want) <= q.tolerance;
  }
  const r = normalizeAnswer(response);
  if (!r) return false;
  return [q.answer, ...q.accepted].map(normalizeAnswer).includes(r);
}

/**
 * Packs a study guide seems to cover, from the words on its pages. Runs on the
 * device; nothing is sent anywhere. Returns packs with at least two keyword hits
 * (or one keyword plus several item names), best first.
 */
export function detectPacks(text: string): { pack: TrainingPack; keys: string[]; score: number }[] {
  const t = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  const res: { pack: TrainingPack; keys: string[]; score: number }[] = [];
  for (const pack of TRAINING_PACKS) {
    const kw = pack.keywords.filter((k) => t.includes(k.toLowerCase())).length;
    const esc = (w: string) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const said = (w: string | undefined) => !!w && w.length > 3 && new RegExp(`\\b${esc(w)}\\b`).test(t);
    const keys = pack.items.filter((i) => said(i.label) || said(i.facts?.capital)).map((i) => i.key);
    const score = kw * 2 + Math.min(keys.length, 10) * 0.5;
    if (kw >= 2 || (kw >= 1 && keys.length >= 2) || keys.length >= 8) res.push({ pack, keys, score });
  }
  return res.sort((a, b) => b.score - a.score);
}
