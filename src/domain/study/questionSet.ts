/**
 * Ready-made question sets: questions already written and checked elsewhere (for
 * example by Claude in a chat with the admin), sent to chosen players from the
 * admin page. A device adds one without any Claude request, so it costs nothing.
 * Also read by scripts/addSet.ts on plain Node: keep to erasable TypeScript.
 */
import type { AnswerBasis, QuestionMode } from './types.ts';
import { validateQuestion } from './grading.ts';

export const SET_FILE_TYPE = 'application/x-pokermans-set+json';
export const SET_LIMITS = { bytes: 20_000_000, questions: 1000, units: 30, pagesPerUnit: 60, name: 80 };

export interface SetQuestion {
  mode: Exclude<QuestionMode, 'locate' | 'order'>;
  prompt: string;
  answer: string;
  choices?: string[];
  accepted?: string[];
  why?: string;
  difficulty?: 1 | 2 | 3;
  /** Where the answer came from; general knowledge is labelled for the player. */
  from: AnswerBasis;
  /** The review and number it was printed as, so a later answer key can be matched. */
  review?: string;
  number?: string;
  /** Compare the typed answer by value (3/4 = 0.75). */
  math?: boolean;
  /** Which of the unit's pages it's from (1 = first). */
  page?: number;
  /** Show that page's picture with the question (a graph, a drawing). */
  picture?: boolean;
}
export interface SetUnit { name: string; examDate?: string; pages: { text: string; image?: string }[]; questions: SetQuestion[] }
export interface QuestionSet { pokermansSet: 1; title: string; subject: string; units: SetUnit[] }

const MODES = ['flashcard', 'mcq', 'tf', 'short', 'cloze'];
const BASES = ['page', 'key', 'notes', 'general'];
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 500)).filter(Boolean) : []);

/** Reads and checks a set. Any problem means the set isn't accepted, so a player never gets a broken question. */
export function parseQuestionSet(raw: unknown): { set: QuestionSet | null; problems: string[] } {
  const problems: string[] = [];
  const o = obj(raw);
  if (o.pokermansSet !== 1) return { set: null, problems: ['This isn’t a PokerMans question set.'] };
  const title = str(o.title, SET_LIMITS.name), subject = str(o.subject, SET_LIMITS.name);
  if (!title) problems.push('The set has no title.');
  if (!subject) problems.push('The set has no subject.');
  const rawUnits = Array.isArray(o.units) ? o.units : [];
  if (!rawUnits.length || rawUnits.length > SET_LIMITS.units) problems.push(`A set needs 1 to ${SET_LIMITS.units} units.`);
  const names = new Set<string>();
  let total = 0;
  const units: SetUnit[] = rawUnits.slice(0, SET_LIMITS.units).map((ru: unknown, ui: number) => {
    const u = obj(ru);
    const name = str(u.name, SET_LIMITS.name);
    const at = name || `Unit ${ui + 1}`;
    if (!name) problems.push(`Unit ${ui + 1} has no name.`);
    if (names.has(name.toLowerCase())) problems.push(`${at}: two units have this name.`);
    names.add(name.toLowerCase());
    const examDate = str(u.examDate, 10);
    if (examDate && !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) problems.push(`${at}: the test date should look like 2026-12-18.`);
    const pages = (Array.isArray(u.pages) ? u.pages : []).map((rp: unknown, pi: number) => {
      const p = obj(rp);
      const image = typeof p.image === 'string' && p.image ? p.image : undefined;
      if (image && !IMAGE.test(image)) problems.push(`${at}, page ${pi + 1}: the picture isn’t a PNG, JPEG or WebP.`);
      return { text: str(p.text, 30_000), ...(image ? { image } : {}) };
    });
    if (pages.length > SET_LIMITS.pagesPerUnit) problems.push(`${at}: at most ${SET_LIMITS.pagesPerUnit} pages.`);
    const rawQs = Array.isArray(u.questions) ? u.questions : [];
    if (!rawQs.length) problems.push(`${at} has no questions.`);
    const seen = new Set<string>();
    const questions = rawQs.map((rq: unknown, qi: number): SetQuestion => {
      const r = obj(rq);
      const here = `${at}, question ${qi + 1}`;
      const choices = strs(r.choices), accepted = strs(r.accepted);
      const q: SetQuestion = {
        mode: str(r.mode, 20) as SetQuestion['mode'], prompt: str(r.prompt, 4000), answer: str(r.answer, 4000),
        from: (str(r.from, 10) || 'page') as AnswerBasis,
        ...(choices.length ? { choices } : {}), ...(accepted.length ? { accepted } : {}), ...(str(r.why, 2000) ? { why: str(r.why, 2000) } : {}),
        ...(r.difficulty === 1 || r.difficulty === 2 || r.difficulty === 3 ? { difficulty: r.difficulty } : {}),
        ...(str(r.review, 200) ? { review: str(r.review, 200) } : {}), ...(str(r.number, 20) ? { number: str(r.number, 20) } : {}),
        ...(r.math === true ? { math: true } : {}), ...(r.picture === true ? { picture: true } : {}),
        ...(r.page !== undefined ? { page: Number(r.page) } : {}),
      };
      if (!MODES.includes(q.mode)) problems.push(`${here}: unknown kind "${q.mode}".`);
      else for (const p of validateQuestion({ mode: q.mode, prompt: q.prompt, answer: q.answer, choices: q.choices })) problems.push(`${here}: ${p.message}.`);
      if (!BASES.includes(q.from)) problems.push(`${here}: "from" should be page, key, notes or general.`);
      if (q.page !== undefined && !pages[q.page - 1]) problems.push(`${here}: there is no page ${r.page}.`);
      if (q.picture && !pages[(q.page ?? 0) - 1]?.image) problems.push(`${here}: it needs a picture, but its page has none.`);
      const k = `${q.mode}|${q.prompt.toLowerCase()}`;
      if (seen.has(k)) problems.push(`${here}: the same question is in this unit twice.`);
      seen.add(k);
      return q;
    });
    total += questions.length;
    return { name, ...(examDate ? { examDate } : {}), pages, questions };
  });
  if (total > SET_LIMITS.questions) problems.push(`A set can have up to ${SET_LIMITS.questions} questions (this one has ${total}).`);
  return problems.length ? { set: null, problems } : { set: { pokermansSet: 1, title, subject, units }, problems };
}

export const countQuestions = (s: QuestionSet) => s.units.reduce((n, u) => n + u.questions.length, 0);
