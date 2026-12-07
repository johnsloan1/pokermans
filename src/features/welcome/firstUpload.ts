import { useSyncExternalStore } from 'react';
import type { DB } from '../../adapters/storage/db';
import { quickUpload, type QuickState } from '../../adapters/quickStart';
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
      writer: byClaude ? claudeWriter(api) : mockProvider,
      promptVersion: byClaude ? CLAUDE_PROMPT_VERSION : MOCK_PROMPT_VERSION,
      reader: byClaude ? claudeReader : deviceReader,
      fallbackReader: deviceReader,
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
      writer: byClaude ? claudeWriter(api) : mockProvider,
      promptVersion: byClaude ? CLAUDE_PROMPT_VERSION : MOCK_PROMPT_VERSION,
      reader: byClaude ? claudeReader : deviceReader,
      fallbackReader: deviceReader,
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

/** Other uploads (the Import page) report their background progress here too, so Home can show it. */
export function reportBackground(s: FirstUploadState | null) { emit(s); }
