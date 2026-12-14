import { useSyncExternalStore } from 'react';
import type { DB } from '../../adapters/storage/db';
import { afterBuild, quickUpload, starterRound, type QuickState } from '../../adapters/quickStart';
import { buildStudyMaterial, isBuilding } from '../../adapters/autoBuild';
import type { Source } from '../../domain/sources/types';
import type { Subject, Unit } from '../../domain/study/types';
import { addQuestionSet } from '../../adapters/questionSets';
import { parseQuestionSet, SET_FILE_TYPE } from '../../domain/study/questionSet';
import { describePacks } from '../../adapters/pictures';
import { readFiles } from '../../adapters/document/readFiles';
import { browserApi } from '../../adapters/sync/api';
import { pendingMaterial, downloadMaterial, confirmMaterial } from '../../adapters/sync/materials';
import { claudeStatus, CLAUDE_READER_ID } from '../../adapters/ocr/claude';
import { claudeReader, deviceReader } from '../../adapters/readers';
import { claudeWriter, CLAUDE_PROMPT_VERSION, CLAUDE_WRITER_ID } from '../../adapters/ai/claude';
import { mockProvider, MOCK_PROMPT_VERSION } from '../../adapters/ai/mock';
import type { Settings } from '../../domain/settings';

/** The quick upload keeps running while the player studies, so its state lives outside any page. */
export interface FirstUploadState extends Partial<QuickState> {
  running: boolean;
  subject: string;
  byClaude: boolean;
  error?: string;
  /** Set when the admin sent this material (not the player's own upload). */
  delivered?: boolean;
}

let current: FirstUploadState | null = null;
const listeners = new Set<() => void>();
const emit = (s: FirstUploadState | null) => { current = s; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

export function useFirstUpload(): FirstUploadState | null {
  return useSyncExternalStore(subscribe, () => current);
}
export function clearFirstUpload() { if (!current?.running) emit(null); }

export interface StartDeps {
  db: DB;
  signedIn: boolean;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  refresh: () => void;
  /** Called once, when the first flashcard round is ready. */
  onRound: (sessionId: string) => void;
}

/**
 * Reads the chosen files, then writes questions in the background. Claude writes
 * them when the player is signed in and Claude is set up (the owner's choice;
 * the welcome screen says so before anything is sent); otherwise the on-device
 * generator (not AI) does.
 */
export async function startFirstUpload(subject: string, files: File[], d: StartDeps): Promise<void> {
  if (current?.running) return;
  emit({ running: true, subject, byClaude: false, stage: 'saving', ready: 0, message: 'Opening your files…' });
  try {
    const read = await readFiles(files, (m) => emit({ ...current!, message: m }));
    if (!read.pages.length) throw new Error(read.errors[0] ?? 'Those files had no pages PokerMans can use.');
    const api = browserApi();
    const claude = d.signedIn ? await claudeStatus(api) : null;
    const byClaude = claude?.available === true;
    if (byClaude) {
      const now = new Date().toISOString();
      await d.updateSettings({ aiConsent: { ...d.settings.aiConsent, [CLAUDE_WRITER_ID]: d.settings.aiConsent[CLAUDE_WRITER_ID] ?? now, [CLAUDE_READER_ID]: d.settings.aiConsent[CLAUDE_READER_ID] ?? now } });
    }
    await d.updateSettings({ firstUploadAt: d.settings.firstUploadAt ?? new Date().toISOString() });
    emit({ ...current!, byClaude });
    let told = false;
    await quickUpload(d.db, subject, read.pages, read.originals, {
      writer: byClaude ? claudeWriter(api, { pictures: true }) : mockProvider,
      promptVersion: byClaude ? CLAUDE_PROMPT_VERSION : MOCK_PROMPT_VERSION,
      reader: byClaude ? claudeReader : deviceReader,
      fallbackReader: deviceReader,
      readMixed: byClaude,
    }, (s) => {
      emit({ ...current!, ...s, running: s.stage !== 'done' && s.stage !== 'failed' });
      if (s.sessionId && !told) { told = true; d.refresh(); d.onRound(s.sessionId); }
    });
    if (current?.stage === 'failed') emit({ ...current, running: false, error: current.message });
  } catch (e) {
    emit({ ...(current ?? { subject, byClaude: false, ready: 0 }), running: false, stage: 'failed', error: (e as Error).message });
  } finally {
    d.refresh();
  }
}

export interface DeliveryDeps {
  db: DB;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  refresh: () => void;
  toast: (msg: string) => void;
  /** Called once, when the 5-card flashcard round from this material is ready. */
  onRound?: (sessionId: string, subject: string) => void;
}

let checking = false;

/** A ready-made question set: its questions go straight into play, and Claude isn't used. */
export async function receiveSet(d: DeliveryDeps, file: Blob, note: string | null, confirm: () => Promise<void>): Promise<void> {
  let raw: unknown = null;
  try { raw = JSON.parse(await file.text()); } catch { /* reported below */ }
  const { set } = parseQuestionSet(raw);
  if (!set) { await confirm(); d.toast('A question set arrived, but PokerMans couldn’t open it.'); return; }
  const r = await addQuestionSet(d.db, set);
  await confirm(); // adding it twice does nothing, so a lost confirmation is harmless
  const firstTime = !d.settings.firstUploadAt;
  if (firstTime) await d.updateSettings({ firstUploadAt: new Date().toISOString() });
  const parts = [r.added ? `${r.added} new ${set.subject} questions are ready` : r.updated ? '' : `You already have “${set.title}”`, r.updated ? `${r.updated} answer${r.updated === 1 ? ' was' : 's were'} corrected` : ''].filter(Boolean);
  d.toast(`${parts.join(', and ')}${r.added && r.pictures.length ? `, with picture practice: ${describePacks(r.pictures)}` : ''}.${note ? ` ${note}` : ''}`);
  d.refresh();
  if (firstTime && r.startWith.length) {
    const src = (await d.db.get('sources', r.sourceId)) as Source;
    d.onRound?.((await starterRound(d.db, src.unitId, r.startWith)).id, set.subject);
  }
}

/**
 * Picks up study material the admin uploaded for this player and adds it exactly
 * like the player's own upload: pages saved to the library, read, and questions
 * written (by Claude when it's set up, else the on-device maker). One upload at a
 * time; the server is told it arrived as soon as the pages are saved here, so it
 * is never added twice. Returns true if something arrived.
 */
export async function receiveMaterial(d: DeliveryDeps): Promise<boolean> {
  if (checking || current?.running) return false;
  checking = true;
  try {
    const api = browserApi();
    const [drop] = await pendingMaterial(api);
    if (!drop) return false;
    const files = await downloadMaterial(api, drop);
    if (drop.files[0]?.type === SET_FILE_TYPE) { await receiveSet(d, files[0], drop.note, () => confirmMaterial(api, drop.id)); return true; }
    const read = await readFiles(files, () => {});
    if (!read.pages.length) {
      // Nothing usable: confirm anyway so it doesn't keep coming back, and say so.
      await confirmMaterial(api, drop.id);
      d.toast(`Study material for ${drop.subject} arrived, but PokerMans couldn't open those files.`);
      return true;
    }
    const claude = await claudeStatus(api);
    const byClaude = claude?.available === true;
    if (byClaude) {
      const now = new Date().toISOString();
      await d.updateSettings({ aiConsent: { ...d.settings.aiConsent, [CLAUDE_WRITER_ID]: d.settings.aiConsent[CLAUDE_WRITER_ID] ?? now, [CLAUDE_READER_ID]: d.settings.aiConsent[CLAUDE_READER_ID] ?? now } });
    }
    const firstTime = !d.settings.firstUploadAt;
    if (firstTime) await d.updateSettings({ firstUploadAt: new Date().toISOString() });
    emit({ running: true, subject: drop.subject, byClaude, delivered: true, stage: 'saving', ready: 0, message: 'Saving the new pages…' });
    d.toast(`New study material for ${drop.subject} arrived${drop.note ? `: ${drop.note}` : ''}. Writing questions now.`);
    let confirmed = false, told = false;
    await quickUpload(d.db, drop.subject, read.pages, read.originals, {
      writer: byClaude ? claudeWriter(api, { pictures: true }) : mockProvider,
      promptVersion: byClaude ? CLAUDE_PROMPT_VERSION : MOCK_PROMPT_VERSION,
      reader: byClaude ? claudeReader : deviceReader,
      fallbackReader: deviceReader,
      readMixed: byClaude,
      unitName: drop.unit ?? 'Added for you',
    }, (s) => {
      emit({ ...current!, ...s, running: s.stage !== 'done' && s.stage !== 'failed' });
      if (s.sourceId && !confirmed) { confirmed = true; d.refresh(); void confirmMaterial(api, drop.id).catch(() => { confirmed = false; }); }
      if (s.sessionId && !told) { told = true; d.refresh(); d.onRound?.(s.sessionId, drop.subject); }
    });
    if (!confirmed) await confirmMaterial(api, drop.id);
    if (current?.stage === 'failed') emit({ ...current, running: false, error: current.message });
    return true;
  } catch (e) {
    if (current?.running) emit({ ...current, running: false, stage: 'failed', error: (e as Error).message });
    return false;
  } finally {
    checking = false;
    d.refresh();
  }
}

/**
 * Carries on with a file that stopped at Claude's limit. Called when the app opens
 * and every few minutes while it's open; does nothing until Claude is available
 * again. Pages already done are skipped. Returns true if a file was worked on.
 */
export async function resumeWaiting(d: Pick<DeliveryDeps, 'db' | 'settings' | 'refresh' | 'toast'>): Promise<boolean> {
  if (checking || current?.running || isBuilding() || !d.settings.aiConsent[CLAUDE_WRITER_ID]) return false;
  checking = true;
  try {
    const source = ((await d.db.getAll('sources')) as Source[]).filter((s) => s.waiting).sort((a, b) => a.waiting!.since.localeCompare(b.waiting!.since))[0];
    if (!source) return false;
    const api = browserApi();
    if (!(await claudeStatus(api)).available) return false;
    const unit = (await d.db.get('units', source.unitId)) as Unit | undefined;
    const subject = unit ? ((await d.db.get('subjects', unit.subjectId)) as Subject | undefined)?.name ?? unit.name : source.title;
    const pictures = !!d.settings.aiConsent[CLAUDE_READER_ID];
    const job: FirstUploadState = { running: true, subject, byClaude: true, ready: 0, stage: 'writing', sourceId: source.id, sessionId: 'resumed', message: 'Carrying on with your pages…' };
    emit(job);
    const r = await buildStudyMaterial(d.db, source.id, {
      writer: claudeWriter(api, { pictures }), promptVersion: CLAUDE_PROMPT_VERSION,
      reader: pictures ? claudeReader : deviceReader, fallbackReader: deviceReader, readMixed: pictures,
      onReady: (ids) => emit({ ...job, ready: ids.length }),
    });
    emit({ ...job, running: false, stage: 'done', ready: r.ready, message: '' });
    const extra = afterBuild(r);
    if (r.ready || extra) d.toast(`${r.ready} more ${subject} question${r.ready === 1 ? '' : 's'} ready.${extra ? ` ${extra}` : ''}`);
    return !r.waiting;
  } catch {
    if (current?.running) emit(null); // still marked as waiting: tried again later
    return false;
  } finally {
    checking = false;
    d.refresh();
  }
}

/** Other uploads (the Import page) report their background progress here too, so Home can show it. */
export function reportBackground(s: FirstUploadState | null) { emit(s); }
