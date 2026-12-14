import type { DB } from './storage/db';
import type { AiProvider } from './ai/provider';
import type { Question } from '../domain/study/types';
import type { Source } from '../domain/sources/types';
import { approveDrafts, pagesOf, runIngestion, setPageReadText } from './ingest';
import { nowIso } from './storage/db';
import { addPicturesFor, pictureCards, withPictures, type UnitPack } from './pictures';

/**
 * One step from an uploaded study guide to study material:
 *  1. read any page photos that have no text yet,
 *  2. add the built-in picture practice (maps, diagrams, timelines) the pages cover,
 *     and write questions from every readable page,
 *  3. put the questions that pass the automatic checks straight into play.
 * Questions that fail a check (an answer missing from its choices, a quote that
 * isn't on the cited page, ...) are kept aside for an optional look. Nothing that
 * was already approved, edited or discarded is changed. Safe to run again: only
 * new or changed pages are processed.
 */
export interface PageReader { (image: Blob, onProgress?: (f: number) => void): Promise<{ text: string; origin: 'ocr' | 'ai'; confidence: number; warnings: string[] }> }

export interface BuildOptions {
  writer: AiProvider;
  promptVersion: string;
  /** Reads a page photo; fallback is used for the remaining pages if it fails (e.g. budget used up). */
  reader: PageReader;
  fallbackReader?: PageReader;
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
}

export async function buildStudyMaterial(db: DB, sourceId: string, o: BuildOptions): Promise<BuildResult> {
  const say = (m: string) => o.onProgress?.(m);
  const notes: string[] = [];

  // 1. Read photos that still need text (never overwrite text the player typed).
  let reader = o.reader;
  // Pages with a picture and little or no text: photos, scanned PDF pages (often
  // just a page number) and slides that are mostly a picture.
  const toRead = (await pagesOf(db, sourceId)).filter((p) => p.imageBlobId && p.textOrigin !== 'manual' && (!p.text.trim() || p.status === 'needs_text' || (p.textOrigin === 'embedded' && p.text.trim().length < 40)));
  for (const [i, p] of toRead.entries()) {
    o.onStep?.({ stage: 'reading', done: i, total: toRead.length });
    if (o.signal?.aborted) return { ready: 0, needsLook: 0, pagesUsed: 0, pagesWithoutText: [], replaced: 0, pictures: [], notes, cancelled: true };
    const label = `Reading page ${p.index}${toRead.length > 1 ? ` (${i + 1} of ${toRead.length})` : ''}…`;
    say(label);
    const rec = (await db.get('blobs', p.imageBlobId!)) as { blob: Blob } | undefined;
    if (!rec) { notes.push(`Page ${p.index}: the photo is missing on this device.`); continue; }
    try {
      await setPageReadText(db, p.id, await reader(rec.blob, (f) => say(`${label} ${Math.round(f * 100)}%`)));
    } catch (e) {
      if (o.fallbackReader && reader !== o.fallbackReader) {
        notes.push(`${(e as Error).message} Reading the rest on this device instead.`);
        reader = o.fallbackReader;
        try { await setPageReadText(db, p.id, await reader(rec.blob, (f) => say(`${label} ${Math.round(f * 100)}%`))); } catch (e2) { notes.push(`Page ${p.index}: ${(e2 as Error).message}`); }
      } else notes.push(`Page ${p.index}: ${(e as Error).message}`);
    }
  }

  // 2. Picture practice first: it's built in and already checked, so it's ready at once.
  say('Looking for maps and diagrams to add…');
  const { packs: pictures, notes: pictureNotes } = await addPicturesFor(db, sourceId);
  notes.push(...pictureNotes);
  const cards = o.onReady ? await pictureCards(db, pictures) : [];

  // Write questions.
  say('Writing questions…');
  const readable = (await pagesOf(db, sourceId)).filter((p) => (p.status === 'ok' || p.status === 'low_confidence') && p.text.trim()).length;
  o.onStep?.({ stage: 'writing', done: 0, total: readable });
  const source = (await db.get('sources', sourceId)) as Source;
  const version = source.round ? `${o.promptVersion}#r${source.round}` : o.promptVersion;
  const early: string[] = [];
  const afterBatch = o.onReady && !o.reviewFirst ? async (j: { draftIds: string[] }) => {
    const ids = j.draftIds.filter((id) => !early.includes(id));
    const qs = (await Promise.all(ids.map((id) => db.get('questions', id)))) as (Question | undefined)[];
    const ok = qs.filter((q): q is Question => !!q && q.status === 'draft').map((q) => q.id);
    if (ok.length) { await approveDrafts(db, ok); early.push(...ok); o.onReady!(withPictures(early, cards)); }
  } : undefined;
  const job = await runIngestion(db, o.writer, sourceId, version, { signal: o.signal, afterBatch, onProgress: (j, m) => { o.onStep?.({ stage: 'writing', done: Math.min(j.pagesGenerated.length, readable), total: readable }); say(m.startsWith('Drafted questions') ? m.replace('Drafted questions for', 'Wrote questions for') : m); } });
  o.onStep?.({ stage: 'finishing', done: 0, total: 1 });
  notes.push(...job.errors.filter((e) => !notes.includes(e)));
  const cancelled = job.stage === 'cancelled';

  // 3. Put checked questions into play.
  const qs = (await Promise.all(job.draftIds.map((id) => db.get('questions', id)))) as (Question | undefined)[];
  const fresh = qs.filter((q): q is Question => !!q && (q.status === 'draft' || q.status === 'flagged' || (early.includes(q.id) && q.status === 'approved')));
  const ok = fresh.filter((q) => q.status === 'draft' || early.includes(q.id));
  if (!o.reviewFirst && ok.length) await approveDrafts(db, ok.map((q) => q.id));

  // 4. This run's questions replace earlier generated ones from this source: on-device
  // (not AI) ones always, earlier Claude ones when this run is Claude too.
  // Only untouched ones (never edited) are archived; edited ones and practice history stay.
  let replaced = 0;
  if (job.draftIds.length) {
    replaced = await archiveGenerated(db, sourceId, (q) => q.origin.jobId !== job.id && (q.origin.kind === 'mock-ai' || o.writer.capabilities.isRealAi));
  }
  const pages = await pagesOf(db, sourceId);
  return {
    ready: o.reviewFirst ? 0 : ok.length,
    needsLook: o.reviewFirst ? fresh.length : fresh.length - ok.length,
    pagesUsed: job.pagesGenerated.length,
    pagesWithoutText: pages.filter((p) => !p.text.trim()).map((p) => p.index),
    replaced,
    pictures,
    notes,
    cancelled,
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
