import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import { openPokerDb, type DB } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { createSource, appendPages, runIngestion, requestCancel, pagesOf, setPageText, approveDrafts, validateDraft, assertConsent, markPageForRegeneration } from '../src/adapters/ingest';
import { MockProvider, MOCK_PROMPT_VERSION } from '../src/adapters/ai/mock';
import { sha256Hex } from '../src/adapters/document/hash';
import { sniffKind } from '../src/adapters/document/files';
import type { AiProvider } from '../src/adapters/ai/provider';

// Synthetic, non-personal sample text only.
const NOTES_P1 = 'Photosynthesis is the process plants use to turn light energy into chemical energy. It takes place in the chloroplasts of leaf cells. The Calvin Cycle fixes carbon dioxide into sugars.';
const NOTES_P2 = 'Osmosis is the movement of water across a partially permeable membrane. Diffusion moves particles from high to low concentration.';
const fakeJpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])], { type: 'image/jpeg' });

let db: DB; let n = 0;
let unitId: string;
beforeEach(async () => {
  db = await openPokerDb(`ing${++n}`);
  const s = await repo.putSubject(db, 'Synthetic Science');
  unitId = (await repo.putUnit(db, s.id, 'Chapter 4')).id;
});

async function mkSource() {
  return createSource(db, {
    unitId, title: 'Synthetic notes', kind: 'mixed', checksum: await sha256Hex(NOTES_P1 + NOTES_P2),
    originals: [{ blob: fakeJpeg(), name: 'page3.jpg' }],
    pages: [
      { text: NOTES_P1, textOrigin: 'embedded' },
      { text: NOTES_P2, textOrigin: 'pasted' },
      { text: '', textOrigin: 'none', image: fakeJpeg() }, // a photographed page with no text
    ],
  });
}

describe('source storage', () => {
  it('stores originals and orders pages; blank photos are flagged', async () => {
    const src = await mkSource();
    const pages = await pagesOf(db, src.id);
    expect(pages.map((p) => p.index)).toEqual([1, 2, 3]);
    expect(pages[2].status).toBe('needs_text');
    expect(await db.count('blobs')).toBe(2);
  });
  it('appends pages without renumbering existing ones', async () => {
    const src = await mkSource();
    const before = await pagesOf(db, src.id);
    await appendPages(db, src.id, [{ text: NOTES_P2, textOrigin: 'pasted' }]);
    const after = await pagesOf(db, src.id);
    expect(after.slice(0, 3)).toEqual(before);
    expect(after[3].index).toBe(4);
  });
  it('detects file types by content', async () => {
    expect(await sniffKind(new Blob(['%PDF-1.4 ...']))).toBe('pdf');
    expect(await sniffKind(fakeJpeg())).toBe('jpeg');
    expect(await sniffKind(new Blob(['hello']))).toBe('unknown');
  });
});

describe('mock ingestion job', () => {
  it('produces source-linked drafts, flags unreadable pages, and is idempotent on retry', async () => {
    const src = await mkSource();
    const p = new MockProvider();
    const job = await runIngestion(db, p, src.id, MOCK_PROMPT_VERSION);
    expect(job.stage).toBe('review');
    const drafts = (await db.getAll('questions')) as any[];
    expect(drafts.length).toBeGreaterThan(2);
    expect(drafts.every((q) => q.status === 'draft' || q.status === 'flagged')).toBe(true);
    expect(drafts.every((q) => q.origin.kind === 'mock-ai')).toBe(true);
    const pages = new Map((await pagesOf(db, src.id)).map((x) => [x.id, x]));
    for (const q of drafts.filter((d) => d.status === 'draft')) {
      expect(validateDraft({ ...q, refs: q.sourceRefs, conceptKey: '', confidence: 1 }, pages)).toEqual([]);
    }
    expect(pages.get(`${src.id}-p3`)!.status).toBe('needs_text');
    expect(pages.get(`${src.id}-p3`)!.warnings?.[0]).toMatch(/cannot read images/);
    const again = await runIngestion(db, p, src.id, MOCK_PROMPT_VERSION);
    expect(again.id).toBe(job.id);
    expect(await db.count('questions')).toBe(drafts.length);
    expect(await db.count('jobs')).toBe(1);
  });
  it('manual text for a photographed page, then regeneration adds only new drafts', async () => {
    const src = await mkSource();
    const p = new MockProvider();
    const job = await runIngestion(db, p, src.id, MOCK_PROMPT_VERSION);
    const n1 = await db.count('questions');
    await setPageText(db, `${src.id}-p3`, 'Mitochondria are the organelles where aerobic respiration releases energy for the cell.');
    await markPageForRegeneration(db, job.id, `${src.id}-p3`);
    await runIngestion(db, p, src.id, MOCK_PROMPT_VERSION);
    expect(await db.count('questions')).toBeGreaterThan(n1);
  });
  it('cancel keeps finished pages and resume completes without duplicates', async () => {
    const src = await mkSource();
    const p = new MockProvider();
    let calls = 0;
    const slow: AiProvider = Object.assign(Object.create(p), {
      extractPage: async (i: any) => { calls++; if (calls === 2) { const j = (await db.getAll('jobs'))[0] as any; await requestCancel(db, j.id); } return p.extractPage(i); },
    });
    const j1 = await runIngestion(db, slow, src.id, MOCK_PROMPT_VERSION);
    expect(j1.stage).toBe('cancelled');
    expect(j1.pagesExtracted.length).toBe(2);
    const j2 = await runIngestion(db, p, src.id, MOCK_PROMPT_VERSION);
    expect(j2.id).toBe(j1.id);
    expect(j2.stage).toBe('review');
    const ids = (await db.getAll('questions') as any[]).map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('approved drafts become study material; drafts are excluded until approved', async () => {
    const src = await mkSource();
    await runIngestion(db, new MockProvider(), src.id, MOCK_PROMPT_VERSION);
    const drafts = (await db.getAll('questions') as any[]).filter((q) => q.status === 'draft');
    await approveDrafts(db, [drafts[0].id]);
    const approved = (await db.getAll('questions') as any[]).filter((q) => q.status === 'approved');
    expect(approved.map((q) => q.id)).toEqual([drafts[0].id]);
  });
  it('blocks off-device providers until consent is given', async () => {
    const remote = { ...new MockProvider(), id: 'remote-x', label: 'Remote', local: false } as unknown as AiProvider;
    await expect(assertConsent(db, remote)).rejects.toThrow(/haven't agreed/);
    await repo.saveSettings(db, { aiConsent: { 'remote-x': new Date().toISOString() } });
    await expect(assertConsent(db, remote)).resolves.toBeUndefined();
  });
  it('rejects drafts whose evidence is not on the cited page', async () => {
    const src = await mkSource();
    const pages = new Map((await pagesOf(db, src.id)).map((x) => [x.id, x]));
    const probs = validateDraft({ conceptKey: '', mode: 'flashcard', prompt: 'Q?', answer: 'A', confidence: 1, refs: [{ sourceId: src.id, pageId: `${src.id}-p1`, excerpt: 'Mars is made of cheese' }] }, pages);
    expect(probs.join()).toMatch(/not found/);
    expect(validateDraft({ conceptKey: '', mode: 'flashcard', prompt: 'Q?', answer: 'A', confidence: 1, refs: [{ sourceId: src.id, pageId: 'nope' }] }, pages).join()).toMatch(/does not resolve/);
  });
});
