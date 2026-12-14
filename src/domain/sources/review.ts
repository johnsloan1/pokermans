import type { SourcePage } from './types';

/**
 * Telling question pages (practice tests, reviews, worksheets) from notes, and
 * finding the notes that could answer them. All of it runs on the device.
 */

const count = (t: string, re: RegExp) => t.match(re)?.length ?? 0;

/** A page that asks questions: a review, practice test, worksheet or fill-in notes. */
export function isQuestionPage(text: string): boolean {
  const numbered = count(text, /^\s*\d{1,3}\s?[.)]\s*\S/gm);
  const blanks = count(text, /_{3,}/g);
  const asks = count(text, /\?/g) + blanks + count(text, /^\s*[A-F]\s?[.)]\s/gm);
  return (numbered >= 3 && asks >= 2) || blanks >= 4 || /^\s*question \d+\b/im.test(text) || /\bcircle (one|the correct)\b/i.test(text);
}

/** An answer key with only numbers and answers ("1. C  2. B"), no questions. */
export function isBareKey(text: string): boolean {
  if (count(text, /\?/g) > 2) return false;
  const letters = count(text, /(?<![\w.])\d{1,3}\s*[.):-]?\s*[A-F](?![\w.)'’])/g);
  if (letters >= 5) return true;
  const short = count(text, /^\s*\d{1,3}\s*[.):-]\s*\S.{0,40}$/gm);
  const head = text.slice(0, 200);
  return (/\b(answer key|answers)\b/i.test(head) || /\bKEY\b/.test(head)) && letters + short >= 3 && count(text, /_{3,}/g) < 3;
}

const COMMON = new Set('the and for are was were that this with from which what who how why when where does did has have had not its into than then them they their there these those each one two can will would could should about best most both same other because using used use between more less following statement describes correctly student name date period'.split(' '));
export const wordsOf = (t: string): string[] => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w)).filter((w) => (w.length > 2 || /\d/.test(w)) && !COMMON.has(w));

type NotePage = Pick<SourcePage, 'id' | 'sourceId' | 'index' | 'text'>;

/**
 * The pages most likely to answer these questions, best first, within a size
 * budget. Rare words count for more than common ones. Bare answer keys always
 * come along: they're short and they're the teacher's own answers.
 */
export function pickNotes(questions: { id: string; text: string }[], all: NotePage[], maxChars = 22_000, maxPages = 30): NotePage[] {
  const mine = new Set(questions.map((p) => p.id));
  const others = all.filter((p) => !mine.has(p.id) && p.text.trim().length >= 20);
  const sets = new Map(others.map((p) => [p.id, new Set(wordsOf(p.text))]));
  const df = new Map<string, number>();
  for (const s of sets.values()) for (const w of s) df.set(w, (df.get(w) ?? 0) + 1);
  const asked = new Set(questions.flatMap((p) => wordsOf(p.text)));
  const score = (p: NotePage) => {
    if (isBareKey(p.text)) return Infinity;
    const s = sets.get(p.id)!;
    let n = 0;
    for (const w of s) if (asked.has(w)) n += Math.log(1 + others.length / df.get(w)!);
    return n / Math.sqrt(8 + s.size);
  };
  const ranked = others.map((p) => ({ p, s: score(p) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const out: NotePage[] = [];
  let used = 0;
  for (const { p } of ranked) {
    if (out.length >= maxPages) break;
    const text = p.text.slice(0, 5000);
    if (used + text.length > maxChars) continue;
    used += text.length;
    out.push({ id: p.id, sourceId: p.sourceId, index: p.index, text });
  }
  return out;
}

/** Letters and digits only: OCR spacing, blanks and punctuation don't matter. */
export const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** How much two prompts share, 0 to 1. */
export function promptOverlap(a: string, b: string): number {
  const x = new Set(wordsOf(a)), y = new Set(wordsOf(b));
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / (x.size + y.size - n);
}
/** Is this question (nearly all of its words) printed on that page? */
export function printedOn(prompt: string, pageText: string): boolean {
  const x = new Set(wordsOf(prompt));
  if (x.size < 3) return false;
  const y = new Set(wordsOf(pageText));
  return [...x].filter((w) => y.has(w)).length / x.size >= 0.75;
}

/** Different "Unit 2: …" / "Chapter 4" headings in the pages: a sign that one file covers several tests. */
export function unitHeadings(pages: { text: string }[]): string[] {
  const seen = new Set<string>();
  for (const p of pages) for (const m of p.text.slice(0, 600).matchAll(/\b(unit|chapter|module)\s+(\d{1,2})\s*[:\-–—]/gi)) seen.add(`${m[1].toLowerCase()} ${m[2]}`);
  return [...seen];
}

/** Files at least this long are checked for several units. */
export const SPLIT_MIN_PAGES = 20;
