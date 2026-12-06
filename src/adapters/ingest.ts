import type { DB } from './storage/db';
import { nowIso, uid } from './storage/db';
import type { AiProvider, DraftQuestion } from './ai/provider';
import { ProviderError } from './ai/provider';
import { fnv1a } from './document/hash';
import type { IngestionJob, Source, SourcePage } from '../domain/sources/types';
import type { Concept, Question, SourceRef } from '../domain/study/types';
import { validateQuestion } from '../domain/study/grading';
import { getSettings } from './storage/repo';

export interface NewPage {
  text: string;
  textOrigin: SourcePage['textOrigin'];
  image?: Blob | null;
  rotation?: SourcePage['rotation'];
  printedPage?: string;
  warnings?: string[];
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
      status: pageStatusFor(p.text, !!p.image), confidence: p.text.trim().length >= 40 ? 0.9 : 0, revision: 1, printedPage: p.printedPage, warnings: p.warnings,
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
  const next: SourcePage = { ...p, text: read.text, textOrigin: read.origin, status, confidence: read.confidence, revision: p.revision + 1, warnings: read.warnings };
  await db.put('pages', next);
  return next;
}

// ---------- jobs ----------
export interface JobCallbacks {
  onProgress?: (job: IngestionJob, message: string) => void;
  signal?: AbortSignal;
  /** Awaited after each batch of pages gets its questions (e.g. to put them into play early). */
  afterBatch?: (job: IngestionJob) => Promise<void>;
}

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

/** Compare quotes loosely: case, spacing, curly quotes, dashes and end punctuation don't matter. */
export function normEvidence(s: string): string {
  return s.toLowerCase().replace(/[\u2018\u2019\u201b`]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\u2026/g, '...')
    .replace(/\s+/g, ' ').trim().replace(/^[\s"'(]+|[\s"'.,;:!?)]+$/g, '');
}

export function validateDraft(d: DraftQuestion, pages: Map<string, SourcePage>): string[] {
  const problems = validateQuestion({ mode: d.mode, prompt: d.prompt, answer: d.answer, choices: d.choices }).map((p) => p.message);
  if (!d.refs.length) problems.push('No source reference');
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
  const unitName = ((await db.get('units', source.unitId)) as { name: string } | undefined)?.name ?? '';
  let pages = await pagesOf(db, sourceId);
  const key = jobKey(sourceId, provider.id, promptVersion);
  let job = (await db.getFromIndex('jobs', 'idempotencyKey', key)) as IngestionJob | undefined;
  if (!job) {
    job = { id: uid('job-'), idempotencyKey: key, sourceId, unitId: source.unitId, providerId: provider.id, promptVersion, stage: 'queued', pagesExtracted: [], pagesGenerated: [], draftIds: [], errors: [], createdAt: nowIso(), updatedAt: nowIso() };
  } else if (job.stage === 'cancelled') {
    job = { ...job, stage: 'queued', cancelRequested: false, errors: [] };
  }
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
  const todo = pages.filter((p) => !job!.pagesGenerated.includes(p.id) && (p.status === 'ok' || p.status === 'low_confidence') && p.text.trim());
  job.stage = 'generating';
  await save('Generating drafts');
  // Batches of 4 pages. When questions go into play early, the first batch is one
  // page, so the first questions are ready sooner.
  for (let i = 0, size = cb.afterBatch ? 1 : 4; i < todo.length; i += size, size = 4) {
    if (await cancelled()) return job;
    const batch = todo.slice(i, i + size);
    try {
      const out = await provider.generateDrafts({ unitName, pages: batch.map((p) => ({ sourceId, pageId: p.id, index: p.index, text: p.text })), scope: 'source_only' }, cb.signal);
      const ts = nowIso();
      const tx = db.transaction(['questions', 'concepts'], 'readwrite');
      const conceptIds = new Map<string, string>();
      for (const c of out.concepts) {
        const id = `con-${fnv1a(`${source.unitId}|${c.title.toLowerCase()}`)}`;
        conceptIds.set(c.key, id);
        if (!(await tx.objectStore('concepts').get(id))) await tx.objectStore('concepts').put({ id, unitId: source.unitId, title: c.title, evidenceRefs: c.refs, createdAt: ts } satisfies Concept);
      }
      for (const d of out.questions) {
        const refPage = pageMap.get(d.refs[0]?.pageId ?? '');
        const id = `draft-${fnv1a(`${job.idempotencyKey}|${refPage?.id}:${refPage?.revision}|${d.mode}|${d.prompt}`)}`;
        if (await tx.objectStore('questions').get(id)) continue; // never overwrite an edited/approved draft
        const problems = validateDraft(d, pageMap);
        const q: Question = {
          id, unitId: source.unitId, conceptIds: conceptIds.get(d.conceptKey) ? [conceptIds.get(d.conceptKey)!] : [], mode: d.mode, prompt: d.prompt, answer: d.answer,
          accepted: d.accepted, choices: d.choices, rationale: d.rationale, difficulty: d.difficulty, sourceRefs: d.refs as SourceRef[],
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
