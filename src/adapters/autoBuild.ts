import type { DB } from './storage/db';
import type { AiProvider } from './ai/provider';
import type { Question } from '../domain/study/types';
import type { Source } from '../domain/sources/types';
import { ProviderError } from './ai/provider';
import { ApiError } from './sync/api';
import { splitIntoUnits } from './sections';
import { isQuestionPage } from '../domain/sources/review';
import { approveDrafts, pagesOf, runIngestion, setPageReadText } from './ingest';
import { nowIso } from './storage/db';
import { addPicturesFor, pictureCards, withPictures, type UnitPack } from './pictures';
import { addMoreQuestions } from './moreQuestions';

/**
 * One step from an uploaded study guide to study material:
 *  1. read any page photos that have no text yet (and large pictures beside short text),
 *  2. sort a long file that covers several units into those units,
 *  3. add the built-in picture practice (maps, diagrams, timelines) the pages cover,
 *     and write questions from every readable page,
 *  4. put the questions that pass the automatic checks straight into play.
 * Questions that fail a check (an answer missing from its choices, a quote that
 * isn't on the cited page, ...) are kept aside for an optional look. Nothing that
 * was already approved, edited or discarded is changed. Safe to run again: only
 * new or changed pages are processed. If Claude's daily or monthly limit is reached part way, the
 * file is marked as waiting and the app carries on once Claude is available.
 */
export interface PageReader { (image: Blob, onProgress?: (f: number) => void): Promise<{ text: string; origin: 'ocr' | 'ai'; confidence: number; warnings: string[] }> }

export interface BuildOptions {
  writer: AiProvider;
  promptVersion: string;
  /** Reads a page photo; fallback is used for the remaining pages if it fails (e.g. budget used up). */
  reader: PageReader;
  fallbackReader?: PageReader;
  /** Also read the pictures of pages that have some text but a large table or diagram too (worth it with Claude, not on-device). */
  readMixed?: boolean;
  /** true = leave the new questions as drafts for the player to approve. */
  reviewFirst?: boolean;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  /** Structured progress for a progress bar: which stage, and how far through it. */
  onStep?: (p: BuildProgress) => void;
  /**
   * Put each batch's checked questions into play as soon as it's written (not only
   * at the end), and report every question that's ready so far. Ignored with reviewFirst.
   */
  onReady?: (approvedIds: string[]) => void;
}

export interface BuildProgress { stage: 'reading' | 'writing' | 'finishing'; done: number; total: number }

export interface BuildResult {
  ready: number;
  needsLook: number;
  pagesUsed: number;
  pagesWithoutText: number[];
  /** Older on-device (not AI) questions from this source that the new ones replaced. */
  replaced: number;
  /** Built-in picture practice this guide's pages brought into the unit. */
  pictures: UnitPack[];
  notes: string[];
  cancelled: boolean;
  /** Set when Claude's limit stopped the run: the rest is made later, on its own. */
  waiting?: { message: string; pagesLeft: number };
  /** The units a long file was sorted into. */
  units?: string[];
  /** Of `ready`: extra questions Claude wrote that ask the same things in other ways. */
  extra?: number;
  /** What an answer key in these pages settled. */
  keyed?: { confirmed: number; corrected: number };
}

/** Pages are read this many at a time, with questions written in between, so a long scan has questions early. */
const READ_CHUNK = 12;
const atLimit = (e: unknown) => (e instanceof ApiError && e.status === 429) || (e instanceof ProviderError && e.kind === 'rate_limited');

const building = new Set<string>();
/** Is any file being worked on in this tab? */
export const isBuilding = () => building.size > 0;

export async function buildStudyMaterial(db: DB, sourceId: string, o: BuildOptions): Promise<BuildResult> {
  if (building.has(sourceId)) throw new Error('These pages are already being worked on.');
  building.add(sourceId);
  try { return await build(db, sourceId, o); } finally { building.delete(sourceId); }
}

async function build(db: DB, sourceId: string, o: BuildOptions): Promise<BuildResult> {
  const say = (m: string) => o.onProgress?.(m);
  const notes: string[] = [];

  // 1. Read photos that still need text (never overwrite text the player typed).
  let reader = o.reader;
  // Pages with a picture and little or no text: photos, scanned PDF pages (often
  // just a page number) and slides that are mostly a picture.
  const toRead = (await pagesOf(db, sourceId)).filter((p) => p.imageBlobId && p.textOrigin !== 'manual' && (!p.text.trim() || p.status === 'needs_text' || (p.textOrigin === 'embedded' && p.text.trim().length < 40)
    || (o.readMixed && p.mixed && p.textOrigin === 'embedded' && !isQuestionPage(p.text))));
  const unread = new Set(toRead.map((p) => p.id));
  let paused: string | undefined;
  const cards: string[] = [];
  const early: string[] = [];
  const version = await (async () => { const s = (await db.get('sources', sourceId)) as Source; return s.round ? `${o.promptVersion}#r${s.round}` : o.promptVersion; })();
  const afterBatch = o.onReady && !o.reviewFirst ? async (j: { draftIds: string[] }) => {
    const ids = j.draftIds.filter((id) => !early.includes(id));
    const qs = (await Promise.all(ids.map((id) => db.get('questions', id)))) as (Question | undefined)[];
    const ok = qs.filter((q): q is Question => !!q && q.status === 'draft').map((q) => q.id);
    if (ok.length) { await approveDrafts(db, ok); early.push(...ok); o.onReady!(withPictures(early, cards)); }
  } : undefined;
  const wroteMsg = (m: string) => say(m.startsWith('Drafted questions') ? m.replace('Drafted questions for', 'Wrote questions for') : m);

  for (const [i, p] of toRead.entries()) {
    // Between chunks, write questions for the notes that can already be read.
    if (i && i % READ_CHUNK === 0) {
      const j = await runIngestion(db, o.writer, sourceId, version, { signal: o.signal, afterBatch, hold: unread, holdQuestions: true, onProgress: (_j, m) => wroteMsg(m) });
      if (j.paused) { paused = j.paused; break; }
    }
    o.onStep?.({ stage: 'reading', done: i, total: toRead.length });
    if (o.signal?.aborted) return { ready: 0, needsLook: 0, pagesUsed: 0, pagesWithoutText: [], replaced: 0, pictures: [], notes, cancelled: true };
    const label = `Reading page ${p.index}${toRead.length > 1 ? ` (${i + 1} of ${toRead.length})` : ''}…`;
    say(label);
    const rec = (await db.get('blobs', p.imageBlobId!)) as { blob: Blob } | undefined;
    if (!rec) { unread.delete(p.id); notes.push(`Page ${p.index}: the photo is missing on this device.`); continue; }
    try {
      await setPageReadText(db, p.id, await reader(rec.blob, (f) => say(`${label} ${Math.round(f * 100)}%`)));
      unread.delete(p.id);
    } catch (e) {
      // Claude's limit: wait for Claude instead of settling for a rougher reading for good.
      if (atLimit(e) && o.writer.capabilities.isRealAi) { paused = (e as Error).message; break; }
      unread.delete(p.id);
      // A page that already has some text keeps it.
      if (p.mixed && p.text.trim().length >= 40) { notes.push(`Page ${p.index}: ${(e as Error).message} Its picture wasn't read.`); continue; }
      if (o.fallbackReader && reader !== o.fallbackReader) {
        notes.push(`${(e as Error).message} Reading the rest on this device instead.`);
        reader = o.fallbackReader;
        try { await setPageReadText(db, p.id, await reader(rec.blob, (f) => say(`${label} ${Math.round(f * 100)}%`))); } catch (e2) { notes.push(`Page ${p.index}: ${(e2 as Error).message}`); }
      } else notes.push(`Page ${p.index}: ${(e as Error).message}`);
    }
  }

  // 2. A long file that covers several units is sorted into them first.
  let units: string[] | undefined;
  if (!paused) {
    try {
      units = (await splitIntoUnits(db, sourceId, o.writer, o.signal)) ?? undefined;
    } catch (e) {
      if (atLimit(e)) paused = (e as Error).message;
      else notes.push(`These pages weren't sorted into units: ${(e as Error).message}`);
    }
  }

  // 3. Picture practice: it's built in and already checked, so it's ready at once.
  say('Looking for maps and diagrams to add…');
  const { packs: pictures, notes: pictureNotes } = await addPicturesFor(db, sourceId);
  notes.push(...pictureNotes);
  if (o.onReady) cards.push(...await pictureCards(db, pictures));

  // 4. Write the questions (notes first come, then reviews, then answer keys).
  say('Writing questions…');
  const readable = (await pagesOf(db, sourceId)).filter((p) => (p.status === 'ok' || p.status === 'low_confidence') && p.text.trim()).length;
  o.onStep?.({ stage: 'writing', done: 0, total: readable });
  const job = await runIngestion(db, o.writer, sourceId, version, { signal: o.signal, afterBatch, hold: unread, holdQuestions: unread.size > 0, onProgress: (j, m) => { o.onStep?.({ stage: 'writing', done: Math.min(j.pagesGenerated.length, readable), total: readable }); wroteMsg(m); } });
  paused = job.paused ?? paused;
  o.onStep?.({ stage: 'finishing', done: 0, total: 1 });
  notes.push(...job.errors.filter((e) => !notes.includes(e)));
  const cancelled = job.stage === 'cancelled';

  // 5. Put checked questions into play.
  const qs = (await Promise.all(job.draftIds.map((id) => db.get('questions', id)))) as (Question | undefined)[];
  const fresh = qs.filter((q): q is Question => !!q && (q.status === 'draft' || q.status === 'flagged' || (early.includes(q.id) && q.status === 'approved')));
  const ok = fresh.filter((q) => q.status === 'draft' || early.includes(q.id));
  if (!o.reviewFirst && ok.length) await approveDrafts(db, ok.map((q) => q.id));

  // 6. This run's questions replace earlier generated ones from this source: on-device
  // (not AI) ones always, earlier Claude ones when this run is Claude too.
  // Only untouched ones (never edited) are archived; edited ones and practice history stay.
  // A run that stopped at the limit leaves them until it's finished.
  let replaced = 0;
  if (job.draftIds.length && !paused) {
    replaced = await archiveGenerated(db, sourceId, (q) => q.origin.jobId !== job.id && (q.origin.kind === 'mock-ai' || o.writer.capabilities.isRealAi));
  }
  // 7. Claude also writes other ways to ask each new question (the other way round,
  // another type). Not when the player is approving drafts first, and never a reason
  // for the upload to fail.
  let extra = 0;
  if (o.writer.moreQuestions && !o.reviewFirst && !cancelled && !paused && ok.length) {
    say('Writing more ways to ask…');
    const touched = [...new Set(ok.map((q) => q.unitId))];
    for (const unitId of touched) {
      try { extra += (await addMoreQuestions(db, o.writer, unitId, { signal: o.signal })).added; }
      catch (e) { notes.push(`Extra questions weren't written this time (${(e as Error).message}). Use “Make more questions” on the unit to try again.`); break; }
    }
  }
  const pages = await pagesOf(db, sourceId);
  const pagesLeft = pages.filter((p) => unread.has(p.id) || (p.text.trim() && !job.pagesGenerated.includes(p.id))).length;
  const waiting = paused && !cancelled ? { message: paused, pagesLeft } : undefined;
  const { waiting: _old, ...src } = (await db.get('sources', sourceId)) as Source;
  await db.put('sources', waiting ? { ...src, waiting: { since: nowIso(), ...waiting } } : src);
  return {
    ready: o.reviewFirst ? 0 : ok.length + extra,
    extra,
    needsLook: o.reviewFirst ? fresh.length : fresh.length - ok.length,
    pagesUsed: job.pagesGenerated.length,
    pagesWithoutText: pages.filter((p) => !p.text.trim()).map((p) => p.index),
    replaced,
    pictures,
    notes,
    cancelled,
    waiting,
    units,
    keyed: job.keyed,
  };
}

const generated = (q: Question) => (q.origin.kind === 'mock-ai' || q.origin.kind === 'ai') && q.revision === 1 && q.status !== 'archived';

async function archiveGenerated(db: DB, sourceId: string, also: (q: Question) => boolean): Promise<number> {
  const all = (await db.getAll('questions')) as Question[];
  const old = all.filter((q) => generated(q) && q.sourceRefs.some((r) => r.sourceId === sourceId) && also(q));
  if (!old.length) return 0;
  const tx = db.transaction('questions', 'readwrite');
  for (const q of old) await tx.store.put({ ...q, status: 'archived', updatedAt: nowIso() });
  await tx.done;
  return old.length;
}

/** Generated questions from this source that would be removed by startOver. */
export async function countGenerated(db: DB, sourceId: string): Promise<number> {
  const all = (await db.getAll('questions')) as Question[];
  return all.filter((q) => generated(q) && q.sourceRefs.some((r) => r.sourceId === sourceId)).length;
}

/**
 * "Start over": archive every generated question from this source that was never
 * edited (drafts, approved and reported ones), and make the next run a fresh one.
 * Questions the player edited or wrote, and practice history, are kept.
 */
export async function startOver(db: DB, sourceId: string): Promise<number> {
  const n = await archiveGenerated(db, sourceId, () => true);
  const s = (await db.get('sources', sourceId)) as Source;
  await db.put('sources', { ...s, round: (s.round ?? 0) + 1, updatedAt: nowIso() });
  return n;
}
