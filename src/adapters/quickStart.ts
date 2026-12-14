import type { DB } from './storage/db';
import * as repo from './storage/repo';
import { createSource, type NewPage } from './ingest';
import { sha256Hex } from './document/hash';
import { buildStudyMaterial, type BuildOptions, type BuildResult } from './autoBuild';
import type { ReadPage } from './document/readFiles';
import { describePacks, pictureCards, withPictures } from './pictures';
import type { Source } from '../domain/sources/types';
import type { Subject } from '../domain/study/types';

/** The first round starts with this many flashcards, as soon as that many are ready. */
export const FIRST_ROUND = 5;
/** Where a quick upload goes until the player organizes it. */
export const FIRST_UNIT_NAME = 'My first upload';

/** What else the player should know after a build: units, answer keys, and what's still to come. */
export function afterBuild(r: Pick<BuildResult, 'waiting' | 'units' | 'keyed'>): string {
  const out: string[] = [];
  if (r.units?.length) out.push(`Sorted into ${r.units.length} units: ${r.units.join(', ')}.`);
  if (r.keyed && r.keyed.confirmed + r.keyed.corrected > 0) out.push(`Answer key found: ${r.keyed.confirmed} answer${r.keyed.confirmed === 1 ? '' : 's'} confirmed, ${r.keyed.corrected} corrected.`);
  if (r.waiting) out.push(`Claude stopped for now with ${r.waiting.pagesLeft} page${r.waiting.pagesLeft === 1 ? '' : 's'} left (${r.waiting.message.replace(/\s*(Try again|The on-device).*$/, '')}) PokerMans does the rest by itself the next time it's open and Claude is available.`);
  return out.join(' ');
}

export interface QuickState {
  stage: 'saving' | 'reading' | 'writing' | 'finishing' | 'done' | 'failed';
  /** Questions ready to study so far. */
  ready: number;
  /** Set once the first flashcard round exists. */
  sessionId?: string;
  sourceId?: string;
  message: string;
  result?: BuildResult;
}

export type QuickOptions = Pick<BuildOptions, 'writer' | 'promptVersion' | 'reader' | 'fallbackReader' | 'readMixed' | 'signal'> & {
  /** Unit to put the pages in (default "My first upload"). */
  unitName?: string;
  /** Start a 5-card flashcard round once 5 are ready (default true). */
  firstRound?: boolean;
};

/**
 * "Upload study material" for a brand-new player: only the subject is asked. The
 * pages go into that subject under "My first upload" (rename or move it later),
 * questions are written and put into play batch by batch, and a 5-card flashcard
 * round is created as soon as 5 are ready, while the rest keep being written.
 */
/**
 * The quick 5-card flashcard round every upload starts with. It remembers its unit,
 * so its results can offer the rest of that test's cards.
 */
export async function starterRound(db: DB, unitId: string, ids: string[], now = new Date()) {
  const pick = ids.slice(0, FIRST_ROUND);
  return repo.createSession(db, { activity: 'flashcards', selection: { kind: 'units', unitIds: [unitId] }, length: pick.length, feedback: 'immediate', questionIds: pick, firstRound: true }, now);
}

export async function quickUpload(db: DB, subjectName: string, pages: ReadPage[], originals: { blob: Blob; name: string }[], o: QuickOptions, onState: (s: QuickState) => void, now = () => new Date()): Promise<QuickState> {
  let state: QuickState = { stage: 'saving', ready: 0, message: 'Saving your pages…' };
  const set = (patch: Partial<QuickState>) => { state = { ...state, ...patch }; onState(state); };
  set({});
  const name = subjectName.trim();
  if (!name) throw new Error('Type the subject first.');
  if (!pages.length) throw new Error('Add at least one page.');

  const subjects = (await db.getAll('subjects')) as Subject[];
  const subject = subjects.find((s) => !s.archived && s.name.trim().toLowerCase() === name.toLowerCase()) ?? (await repo.putSubject(db, name, now()));
  const unitName = o.unitName?.trim() || FIRST_UNIT_NAME;
  const units = (await db.getAll('units')) as { id: string; subjectId: string; name: string; archived?: boolean }[];
  const unit = (o.unitName?.trim() && units.find((u) => u.subjectId === subject.id && !u.archived && u.name.trim().toLowerCase() === unitName.toLowerCase()))
    || (await repo.putUnit(db, subject.id, unitName, undefined, now()));
  const newPages: NewPage[] = pages.map((p) => ({ text: p.text, textOrigin: p.kind === 'pdf' || p.kind === 'doc' ? 'embedded' : p.kind === 'text' ? 'pasted' : 'none', image: p.blob ?? null, warnings: p.warnings, mixed: p.mixed }));
  const kinds = new Set(pages.map((p) => p.kind));
  const kind: Source['kind'] = kinds.size > 1 ? 'mixed' : kinds.has('pdf') ? 'pdf' : kinds.has('doc') ? 'document' : kinds.has('image') ? 'images' : 'text';
  const checksum = await sha256Hex(pages.map((p) => p.checksum).join('|'));
  const source = await createSource(db, { unitId: unit.id, title: originals[0]?.name ?? `${name} notes`, kind, checksum, originals, pages: newPages }, now());
  set({ sourceId: source.id, stage: 'reading', message: 'Reading your pages…' });

  const startRound = async (ids: string[]) => {
    if (o.firstRound === false || state.sessionId || !ids.length) return;
    set({ sessionId: (await starterRound(db, unit.id, ids, now())).id });
  };
  let starting: Promise<void> = Promise.resolve();
  const result = await buildStudyMaterial(db, source.id, {
    ...o,
    reviewFirst: false,
    onStep: (p) => set({ stage: p.stage, message: p.stage === 'reading' ? `Reading page ${Math.min(p.done + 1, p.total)} of ${p.total}…` : p.stage === 'writing' ? 'Writing your flashcards…' : 'Checking the questions…' }),
    onReady: (ids) => {
      set({ ready: ids.length });
      if (ids.length >= FIRST_ROUND) starting = starting.then(() => startRound(ids));
    },
  });
  await starting;
  // Fewer than 5 in all: start with what there is.
  const pictureCount = result.pictures.reduce((n, p) => n + p.count, 0);
  const total = result.ready + pictureCount;
  if (!state.sessionId && total > 0) {
    const approved = (await db.getAll('questions')).filter((q) => q.status === 'approved' && q.sourceRefs?.some((r: { sourceId: string }) => r.sourceId === source.id)).map((q) => q.id as string);
    const pics = await pictureCards(db, result.pictures);
    await startRound(approved.length >= 3 ? withPictures(approved, pics) : [...approved, ...pics]);
  }
  const extra = afterBuild(result);
  set({ stage: total > 0 || result.waiting ? 'done' : 'failed', ready: Math.max(state.ready, total), result, message: total > 0 ? `${total} questions ready${pictureCount ? `, with picture practice: ${describePacks(result.pictures)}` : ''}.${extra ? ` ${extra}` : ''}` : result.waiting ? extra : 'No questions could be made from these pages.' });
  return state;
}
