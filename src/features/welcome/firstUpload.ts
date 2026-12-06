import { useSyncExternalStore } from 'react';
import type { DB } from '../../adapters/storage/db';
import { quickUpload, type QuickState } from '../../adapters/quickStart';
import { readFiles } from '../../adapters/document/readFiles';
import { browserApi } from '../../adapters/sync/api';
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
