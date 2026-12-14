import type { PackItem, PackTemplate, QuestionFigure, TrainingPack } from './types';
import { mathEqual, normalizeAnswer } from '../study/grading';
import { PACKS } from './catalog';

export type { TrainingPack, PackItem, PackTemplate, QuestionFigure, PackInfo } from './types';
export { PACKS, packInfo, loadPack, loadedPack } from './catalog';

export const itemOf = (pack: TrainingPack, key: string) => pack.items.find((i) => i.key === key);

/** Explore's tap bubble for this item, for example "Austin, Texas". */
export function popupText(pack: TrainingPack, item: PackItem): string {
  for (const p of pack.popup ?? []) {
    const got = fillPrompt({ prompt: p } as PackTemplate, item);
    if (got) return got;
  }
  return item.label;
}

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
  /** The answer in words, when `answer` is an item key. */
  answerLabel?: string;
  accepted: string[];
  choices?: string[];
  tolerance?: number;
  caseSensitive?: boolean;
  math?: boolean;
  kind: PackTemplate['kind'];
  figure: QuestionFigure;
  rationale: string;
}

/** One question for an item, or null if this template doesn't fit it. */
export function packQuestion(pack: TrainingPack, t: PackTemplate, item: PackItem): PackQuestion | null {
  if (t.kind === 'order') return null; // puzzles, not one question per item
  if (t.keys && !t.keys.includes(item.key)) return null;
  const prompt = fillPrompt(t, item);
  if (prompt === null) return null;
  const answer = t.kind === 'locate' ? item.key : t.kind === 'name' ? item.label : item.facts![t.fact!];
  const alt = t.kind === 'name' ? item.aliases ?? [] : t.kind === 'fact' ? (item.facts?.[`${t.fact}Alt`]?.split('|') ?? []) : [];
  return {
    id: `tg-${pack.id}-${t.id}-${item.key}`,
    prompt, answer, answerLabel: t.kind === 'locate' ? item.label : undefined, accepted: alt, choices: t.choices, tolerance: t.tolerance, caseSensitive: t.caseSensitive, math: t.math, kind: t.kind,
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
export function gradePackAnswer(q: Pick<PackQuestion, 'kind' | 'answer' | 'accepted' | 'tolerance' | 'caseSensitive' | 'math'>, response: string): boolean {
  if (q.kind === 'locate') return response === q.answer;
  if (q.math) return mathEqual([q.answer, ...q.accepted], response);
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
 * device; nothing is sent anywhere, and no pack has to be downloaded.
 */
export function detectPacks(text: string): { pack: (typeof PACKS)[number]; hits: number; score: number }[] {
  const t = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  const esc = (w: string) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const said = (w: string) => new RegExp(`\\b${esc(w)}(?:s|es)?\\b`).test(t);
  const res: { pack: (typeof PACKS)[number]; hits: number; score: number }[] = [];
  for (const pack of PACKS) {
    const kw = pack.keywords.filter(said).length;
    const terms = (pack.terms ?? []).filter(said).length;
    const score = kw + Math.min(terms, 10) / 2;
    if (kw >= 2 || (kw >= 1 && terms >= 2) || terms >= 8) res.push({ pack, hits: kw + terms, score });
  }
  return res.sort((a, b) => b.score - a.score);
}
