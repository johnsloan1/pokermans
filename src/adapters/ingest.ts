import type { DB } from './storage/db';
import { nowIso, uid } from './storage/db';
import type { AiProvider, DraftQuestion, GenerateOutput } from './ai/provider';
import { ProviderError } from './ai/provider';
import { fnv1a } from './document/hash';
import type { IngestionJob, Source, SourcePage } from '../domain/sources/types';
import type { Concept, Question, SourceRef } from '../domain/study/types';
import { normalizeAnswer, validateQuestion } from '../domain/study/grading';
import { getSettings } from './storage/repo';
import { normEvidence } from './evidence';
import { applyKeyAnswers, isOpen, subjectMaterial } from './keys';
import { isBareKey, isQuestionPage, pickNotes, printedOn, promptOverlap } from '../domain/sources/review';

export { normEvidence };

export interface NewPage {
  text: string;
  textOrigin: SourcePage['textOrigin'];
  image?: Blob | null;
  rotation?: SourcePage['rotation'];
  printedPage?: string;
  warnings?: string[];
  mixed?: boolean;
}

export function pageStatusFor(text: string, hasImage: boolean): SourcePage['status'] {
  const t = text.trim();
  if (t.length >= 40) return 'ok';
  if (t.length > 0) return 'low_confidence';
  return hasImage ? 'needs_text' : 'unreadable';
}

export async function findSourceByChecksum(db: DB, checksum: string): Promise<Source | undefined> {
  return (await db.getFromIndex('sources', 'checksum', checksum)) as Source | undefined;
}

/** Stores originals privately and creates the source with ordered pages, atomically. */
export async function createSource(db: DB, input: { unitId: string; title: string; kind: Source['kind']; checksum: string; originals: { blob: Blob; name: string }[]; pages: NewPage[]; teacher?: string }, now = new Date()): Promise<Source> {
  const ts = nowIso(now);
  const source: Source = { id: uid('src-'), unitId: input.unitId, title: input.title.trim() || 'Untitled source', kind: input.kind, checksum: input.checksum, originalBlobIds: [], fileNames: input.originals.map((o) => o.name), teacher: input.teacher, createdAt: ts, updatedAt: ts };
  const tx = db.transaction(['sources', 'pages', 'blobs'], 'readwrite');
  for (const o of input.originals) {
    const id = uid('blob-');
    await tx.objectStore('blobs').put({ id, blob: o.blob, name: o.name, kind: 'original' });
    source.originalBlobIds.push(id);
  }
  await tx.objectStore('sources').put(source);
  await writePages(tx, source.id, input.pages, 1);
  await tx.done;
  return source;
}

async function writePages(tx: { objectStore(n: string): any }, sourceId: string, pages: NewPage[], startIndex: number) {
  let i = startIndex;
  for (const p of pages) {
    let imageBlobId: string | undefined;
    if (p.image) { imageBlobId = uid('blob-'); await tx.objectStore('blobs').put({ id: imageBlobId, blob: p.image, kind: 'page' }); }
    const page: SourcePage = {
      id: `${sourceId}-p${i}`, sourceId, index: i, imageBlobId, rotation: p.rotation ?? 0, text: p.text, textOrigin: p.text.trim() ? p.textOrigin : 'none',
      status: pageStatusFor(p.text, !!p.image), confidence: p.text.trim().length >= 40 ? 0.9 : 0, revision: 1, printedPage: p.printedPage, warnings: p.warnings, mixed: p.mixed || undefined,
    };
    await tx.objectStore('pages').put(page);
    i++;
  }
}

/** Append pages to an existing source without touching earlier pages or learning history. */
export async function appendPages(db: DB, sourceId: string, pages: NewPage[]): Promise<void> {
  const tx = db.transaction(['sources', 'pages', 'blobs'], 'readwrite');
  const existing = (await tx.objectStore('pages').index('sourceId').getAll(sourceId)) as SourcePage[];
  const start = existing.reduce((m, p) => Math.max(m, p.index), 0) + 1;
  await writePages(tx, sourceId, pages, start);
  const s = (await tx.objectStore('sources').get(sourceId)) as Source;
  await tx.objectStore('sources').put({ ...s, updatedAt: nowIso() });
  await tx.done;
}

export async function pagesOf(db: DB, sourceId: string): Promise<SourcePage[]> {
  return ((await db.getAllFromIndex('pages', 'sourceId', sourceId)) as SourcePage[]).sort((a, b) => a.index - b.index);
}

/** Learner types or corrects a page's text (manual correction always works). */
export async function setPageText(db: DB, pageId: string, text: string): Promise<SourcePage> {
  const p = (await db.get('pages', pageId)) as SourcePage;
  const next: SourcePage = { ...p, text, textOrigin: 'manual', status: pageStatusFor(text, !!p.imageBlobId), confidence: text.trim() ? 1 : 0, revision: p.revision + 1, warnings: [] };
  await db.put('pages', next);
  return next;
}

/** Stores text read from a page photo (on-device reader or Claude). The learner can still edit it. */
export async function setPageReadText(db: DB, pageId: string, read: { text: string; origin: 'ocr' | 'ai'; confidence: number; warnings: string[] }): Promise<SourcePage> {
  const p = (await db.get('pages', pageId)) as SourcePage;
  let status = pageStatusFor(read.text, !!p.imageBlobId);
  if (status === 'ok' && read.confidence < 0.6) status = 'low_confidence';
  const next: SourcePage = { ...p, text: read.text, textOrigin: read.origin, status, confidence: read.confidence, revision: p.revision + 1, warnings: read.warnings, mixed: undefined };
  await db.put('pages', next);
  return next;
}

// ---------- jobs ----------
export interface JobCallbacks {
  onProgress?: (job: IngestionJob, message: string) => void;
  signal?: AbortSignal;
  /** Awaited after each batch of pages gets its questions (e.g. to put them into play early). */
  afterBatch?: (job: IngestionJob) => Promise<void>;
  /** Pages to leave for a later run (their picture hasn't been read yet). */
  hold?: Set<string>;
  /** Leave question pages for a later run, when all the notes that may answer them have been read. */
  holdQuestions?: boolean;
}

/** Short pages (slides) share a request; a full page counts for about a quarter of one. */
const BATCH = { pages: 4, shortPages: 8, shortChars: 3000, reviewPages: 4, reviewChars: 5500 };

type Group = { kind: 'notes' | 'review' | 'key'; pages: SourcePage[] };

/** Pages in order, grouped into requests. Groups never cross from one unit to the next. */
export function groupPages(todo: SourcePage[], unitOf: (p: SourcePage) => string, reviews: boolean, firstAlone: boolean): Group[] {
  const out: Group[] = [];
  const keys: SourcePage[] = [];
  const size = (g: Group) => g.pages.reduce((n, p) => n + p.text.length, 0);
  for (const p of todo) {
    if (reviews && isBareKey(p.text)) { keys.push(p); continue; }
    const kind = reviews && isQuestionPage(p.text) ? 'review' : 'notes';
    const g = [...out].reverse().find((x) => x.kind === kind);
    const sum = g ? size(g) + p.text.length : 0;
    const fits = !!g && unitOf(g.pages[0]) === unitOf(p) && !(firstAlone && g === out[0])
      && (kind === 'review' ? g.pages.length < BATCH.reviewPages && sum <= BATCH.reviewChars
        : g.pages.length < (reviews && sum <= BATCH.shortChars ? BATCH.shortPages : BATCH.pages));
    if (fits) g!.pages.push(p); else out.push({ kind, pages: [p] });
  }
  // Keys last: by then the questions they answer exist.
  for (let i = 0; i < keys.length; i += BATCH.reviewPages) out.push({ kind: 'key', pages: keys.slice(i, i + BATCH.reviewPages) });
  return out;
}

/** The unit a page belongs to (a long file can cover several). */
export const unitOfPage = (s: Source, index: number): string => s.sections?.find((x) => index >= x.from && index <= x.to)?.unitId ?? s.unitId;

/** One job per source + provider + prompt version. Re-running resumes it and only processes new pages. */
export function jobKey(sourceId: string, providerId: string, promptVersion: string): string {
  return `${sourceId}|${providerId}|${promptVersion}`;
}

/** Mark a page for regeneration (e.g. after its text was corrected). Existing drafts are kept. */
export async function markPageForRegeneration(db: DB, jobId: string, pageId: string): Promise<void> {
  const j = (await db.get('jobs', jobId)) as IngestionJob | undefined;
  if (j) await db.put('jobs', { ...j, pagesGenerated: j.pagesGenerated.filter((x) => x !== pageId), pagesExtracted: j.pagesExtracted.filter((x) => x !== pageId), updatedAt: nowIso() });
}

export async function requestCancel(db: DB, jobId: string): Promise<void> {
  const j = (await db.get('jobs', jobId)) as IngestionJob | undefined;
  if (j) await db.put('jobs', { ...j, cancelRequested: true, updatedAt: nowIso() });
}

/** Ensures consent before any provider that sends data off-device. */
export async function assertConsent(db: DB, provider: AiProvider): Promise<void> {
  if (provider.local) return;
  const s = await getSettings(db);
  if (!s.aiConsent[provider.id]) throw new ProviderError(`You haven't agreed to send material to ${provider.label}.`, 'consent_required');
}

export function validateDraft(d: DraftQuestion, pages: Map<string, SourcePage>): string[] {
  const problems = validateQuestion({ mode: d.mode, prompt: d.prompt, answer: d.answer, choices: d.choices }).map((p) => p.message);
  if (!d.refs.length) problems.push('No source reference');
  if (d.problem) problems.push(d.problem);
  for (const r of d.refs) {
    const p = pages.get(r.pageId);
    if (!p || p.sourceId !== r.sourceId) { problems.push('Source reference does not resolve to an uploaded page'); continue; }
    if (r.excerpt) {
      if (!normEvidence(p.text).includes(normEvidence(r.excerpt))) problems.push('Quoted evidence not found on the cited page');
    }
  }
  return problems;
}

/**
 * Runs (or resumes) extraction + draft generation for a source. Idempotent:
 * the same source pages + provider + prompt version reuse one job, completed
 * pages are skipped, and draft IDs are deterministic so retries never duplicate.
 */
export async function runIngestion(db: DB, provider: AiProvider, sourceId: string, promptVersion: string, cb: JobCallbacks = {}): Promise<IngestionJob> {
  await assertConsent(db, provider);
  const source = (await db.get('sources', sourceId)) as Source;
  const unitNames = new Map(((await db.getAll('units')) as { id: string; name: string }[]).map((u) => [u.id, u.name]));
  const unitOf = (p: { index: number }) => unitOfPage(source, p.index);
  let pages = await pagesOf(db, sourceId);
  const key = jobKey(sourceId, provider.id, promptVersion);
  let job = (await db.getFromIndex('jobs', 'idempotencyKey', key)) as IngestionJob | undefined;
  if (!job) {
    job = { id: uid('job-'), idempotencyKey: key, sourceId, unitId: source.unitId, providerId: provider.id, promptVersion, stage: 'queued', pagesExtracted: [], pagesGenerated: [], draftIds: [], errors: [], createdAt: nowIso(), updatedAt: nowIso() };
  } else if (job.stage === 'cancelled') {
    job = { ...job, stage: 'queued', cancelRequested: false, errors: [] };
  } else if (job.paused) job = { ...job, errors: [] };
  job = { ...job, paused: undefined };
  const save = async (msg: string) => {
    // Preserve a cancel request written by another caller since our last read.
    const stored = (await db.get('jobs', job!.id)) as IngestionJob | undefined;
    const keepCancel = job!.stage !== 'cancelled' && !!stored?.cancelRequested;
    job = { ...job!, cancelRequested: keepCancel || undefined, updatedAt: nowIso() };
    await db.put('jobs', job);
    cb.onProgress?.(job, msg);
  };
  const cancelled = async () => {
    const fresh = (await db.get('jobs', job!.id)) as IngestionJob | undefined;
    if (cb.signal?.aborted || fresh?.cancelRequested) { job = { ...job!, stage: 'cancelled', cancelRequested: false }; await save('Cancelled. Finished pages are kept; you can resume.'); return true; }
    return false;
  };
  await save('Starting');

  // Stage 1: extraction (per page, resumable)
  job.stage = 'extracting';
  for (const p of pages) {
    if (job.pagesExtracted.includes(p.id)) continue;
    if (await cancelled()) return job;
    let image: Blob | undefined;
    if (p.imageBlobId) image = ((await db.get('blobs', p.imageBlobId)) as { blob: Blob } | undefined)?.blob;
    try {
      const out = await provider.extractPage({ pageId: p.id, existingText: p.text, image }, cb.signal);
      if (out.text !== p.text || out.warnings.length) {
        const origin = out.text !== p.text ? (provider.capabilities.isRealAi ? 'ai' : 'mock') : p.textOrigin;
        const updated: SourcePage = { ...p, text: out.text, textOrigin: origin, confidence: out.confidence, warnings: out.warnings, status: out.confidence < 0.3 ? (out.text.trim() ? 'low_confidence' : 'needs_text') : pageStatusFor(out.text, !!p.imageBlobId), revision: out.text !== p.text ? p.revision + 1 : p.revision };
        await db.put('pages', updated);
      }
      job.pagesExtracted = [...job.pagesExtracted, p.id];
      await save(`Read page ${p.index}`);
    } catch (e) {
      if (e instanceof ProviderError && e.kind === 'cancelled') { if (await cancelled()) return job; }
      job.errors = [...job.errors, `Page ${p.index}: ${(e as Error).message}`];
      await save(`Page ${p.index} failed`);
    }
  }

  // Stage 2: generation from readable pages
  pages = await pagesOf(db, sourceId);
  const pageMap = new Map(pages.map((p) => [p.id, p]));
  const reviews = !!provider.answerReview;
  const todo = pages.filter((p) => !job!.pagesGenerated.includes(p.id) && (p.status === 'ok' || p.status === 'low_confidence') && p.text.trim()
    && !cb.hold?.has(p.id) && !(cb.holdQuestions && reviews && (isQuestionPage(p.text) || isBareKey(p.text))));
  job.stage = 'generating';
  await save('Generating drafts');
  const images = async (ps: SourcePage[]) => Promise.all(ps.map(async (p) => ({
    sourceId, pageId: p.id, index: p.index, text: p.text,
    image: p.imageBlobId ? ((await db.get('blobs', p.imageBlobId)) as { blob: Blob } | undefined)?.blob : undefined,
  })));
  /** Lets a key settle questions that are already there. */
  const useKey = async (batch: SourcePage[], open: Question[]) => {
    if (!provider.applyKey || !open.length) return;
    for (let i = 0; i < open.length; i += 100) {
      const found = await provider.applyKey({
        pages: await images(batch),
        questions: open.slice(i, i + 100).map((q) => ({ id: q.id, review: q.review?.title ?? '', number: q.review?.number ?? '', prompt: q.prompt, choices: q.choices ?? [], answer: q.answer })),
      }, cb.signal);
      const n = await applyKeyAnswers(db, found);
      job!.keyed = { confirmed: (job!.keyed?.confirmed ?? 0) + n.confirmed, corrected: (job!.keyed?.corrected ?? 0) + n.corrected };
    }
  };
  // When questions go into play early, the first batch is one page, so the first
  // questions are ready sooner.
  for (const { kind, pages: batch } of groupPages(todo, unitOf, reviews, !!cb.afterBatch && !job.pagesGenerated.length)) {
    if (await cancelled()) return job;
    const unitId = unitOf(batch[0]);
    const unitName = unitNames.get(unitId) ?? '';
    try {
      let out: GenerateOutput;
      let dupes: Question[] = [];
      if (kind === 'notes') {
        out = await provider.generateDrafts({ unitName, pages: batch.map((p) => ({ sourceId, pageId: p.id, index: p.index, text: p.text })), scope: 'source_only' }, cb.signal);
      } else {
        const mat = await subjectMaterial(db, source.unitId);
        const ids = new Set(batch.map((p) => p.id));
        const elsewhere = mat.questions.filter((q) => q.status !== 'archived' && !!q.answerBasis && !q.sourceRefs.some((r) => ids.has(r.pageId)));
        if (kind === 'key') {
          // Reviews from this same file first: a key usually travels with its review.
          const open = elsewhere.filter(isOpen).sort((a, b) => Number(b.sourceRefs.some((r) => r.sourceId === sourceId)) - Number(a.sourceRefs.some((r) => r.sourceId === sourceId)));
          await useKey(batch, open.slice(0, 200));
          out = { summary: '', concepts: [], questions: [], warnings: [] };
        } else {
          // The same review with answers filled in settles the earlier, unanswered copy.
          await useKey(batch, elsewhere.filter((q) => isOpen(q) && batch.some((p) => printedOn(q.prompt, p.text))));
          dupes = elsewhere;
          const notes = pickNotes(batch, mat.pages);
          for (const n of notes) if (!pageMap.has(n.id)) pageMap.set(n.id, mat.pages.find((p) => p.id === n.id)!);
          out = await provider.answerReview!({ subjectName: mat.subjectName, unitName, pages: await images(batch), notes: notes.map((n) => ({ sourceId: n.sourceId, pageId: n.id, index: n.index, text: n.text })) }, cb.signal);
        }
      }
      if (dupes.length) {
        const now = (await Promise.all(dupes.map((q) => db.get('questions', q.id)))) as Question[];
        out.questions = out.questions.filter((d) => !now.some((q) => q && promptOverlap(q.prompt, d.prompt) >= 0.8 && normalizeAnswer(q.answer) === normalizeAnswer(d.answer)));
      }
      const ts = nowIso();
      const tx = db.transaction(['questions', 'concepts'], 'readwrite');
      const conceptIds = new Map<string, string>();
      for (const c of out.concepts) {
        const id = `con-${fnv1a(`${unitId}|${c.title.toLowerCase()}`)}`;
        conceptIds.set(c.key, id);
        if (!(await tx.objectStore('concepts').get(id))) await tx.objectStore('concepts').put({ id, unitId, title: c.title, evidenceRefs: c.refs, createdAt: ts } satisfies Concept);
      }
      for (const d of out.questions) {
        const refPage = pageMap.get(d.refs[0]?.pageId ?? '');
        const id = `draft-${fnv1a(`${job.idempotencyKey}|${refPage?.id}:${refPage?.revision}|${d.mode}|${d.prompt}`)}`;
        if (await tx.objectStore('questions').get(id)) continue; // never overwrite an edited/approved draft
        const problems = validateDraft(d, pageMap);
        const q: Question = {
          id, unitId, conceptIds: conceptIds.get(d.conceptKey) ? [conceptIds.get(d.conceptKey)!] : [], mode: d.mode, prompt: d.prompt, answer: d.answer,
          accepted: d.accepted, choices: d.choices, rationale: d.rationale, difficulty: d.difficulty, sourceRefs: d.refs as SourceRef[],
          ...(d.answerBasis ? { answerBasis: d.answerBasis, review: d.review, pagePicture: d.pagePicture } : {}),
          status: problems.length ? 'flagged' : 'draft', revision: 1,
          origin: { kind: provider.capabilities.isRealAi ? 'ai' : 'mock-ai', provider: provider.id, promptVersion, jobId: job.id, confidence: problems.length ? 0 : d.confidence },
          createdAt: ts, updatedAt: ts,
        };
        if (problems.length) q.hint = `Flagged automatically: ${problems.join('; ')}`;
        await tx.objectStore('questions').put(q);
        job.draftIds = [...job.draftIds, id];
      }
      await tx.done;
      job.pagesGenerated = [...job.pagesGenerated, ...batch.map((p) => p.id)];
      if (out.warnings.length) job.errors = [...job.errors, ...out.warnings];
      await save(`Drafted questions for ${job.pagesGenerated.length} page(s)`);
      await cb.afterBatch?.(job);
    } catch (e) {
      if (e instanceof ProviderError && e.kind === 'cancelled') { if (await cancelled()) return job; }
      // At the limit, asking again for every remaining page is pointless: stop here and carry on later.
      if (e instanceof ProviderError && e.kind === 'rate_limited') { job.paused = e.message; break; }
      job.errors = [...job.errors, `Generation: ${(e as Error).message}`];
      await save('Generation failed for some pages');
    }
  }
  job.stage = 'review';
  await save('Ready for review');
  return job;
}

export async function approveDrafts(db: DB, ids: string[]): Promise<void> {
  const tx = db.transaction('questions', 'readwrite');
  for (const id of ids) {
    const q = (await tx.store.get(id)) as Question | undefined;
    if (q && (q.status === 'draft' || q.status === 'flagged')) await tx.store.put({ ...q, status: 'approved', updatedAt: nowIso() });
  }
  await tx.done;
}
