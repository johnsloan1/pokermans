import { useEffect, useRef, useState } from 'react';
import { showDate } from '../../domain/time';
import { useApp } from '../../app/store';
import { setPageReadText, markPageForRegeneration } from '../../adapters/ingest';
import { browserApi } from '../../adapters/sync/api';
import { claudeStatus, readWithClaude, CLAUDE_READER_ID, type ClaudeStatus } from '../../adapters/ocr/claude';
import { Confirm } from '../../components/ui';
import type { IngestionJob, SourcePage as Page } from '../../domain/sources/types';

const api = browserApi();
type Reader = 'device' | 'claude';

/**
 * "Read text from photos": fills in page text from the page image, either on this
 * device (free, private, printed text) or with Claude (better, sends the photo to
 * Anthropic, needs the learner's consent). The learner reviews and can edit the result.
 */
export function ReadPhotos({ pages, current, job }: { pages: Page[]; current?: Page; job?: IngestionJob }) {
  const { db, settings, updateSettings, refresh, toast, account } = useApp();
  const [reader, setReader] = useState<Reader>('device');
  const [claude, setClaude] = useState<ClaudeStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<null | { kind: 'consent' | 'overwrite'; targets: Page[] }>(null);
  const stop = useRef(false);

  const signedIn = !!account;
  useEffect(() => { if (signedIn) claudeStatus(api).then(setClaude); }, [signedIn]);

  const withImage = pages.filter((p) => p.imageBlobId);
  const needing = withImage.filter((p) => p.status !== 'ok' || !p.text.trim());
  if (!withImage.length) return null;

  const claudeReady = !!account && claude?.available === true;
  const consented = !!settings.aiConsent[CLAUDE_READER_ID];

  function start(targets: Page[]) {
    setError(null);
    if (!targets.length) return;
    if (reader === 'claude' && !consented) { setAsk({ kind: 'consent', targets }); return; }
    const typed = targets.filter((p) => p.textOrigin === 'manual' && p.text.trim());
    if (typed.length) { setAsk({ kind: 'overwrite', targets }); return; }
    void run(targets);
  }

  async function run(targets: Page[]) {
    stop.current = false;
    let done = 0;
    const problems: string[] = [];
    try {
      for (const p of targets) {
        if (stop.current) break;
        const label = targets.length > 1 ? `page ${p.index} (${done + 1} of ${targets.length})` : `page ${p.index}`;
        setBusy(`Reading ${label}…`);
        const rec = (await db.get('blobs', p.imageBlobId!)) as { blob: Blob } | undefined;
        if (!rec) { problems.push(`Page ${p.index}: the photo is missing on this device.`); continue; }
        try {
          if (reader === 'device') {
            const { readOnDevice } = await import('../../adapters/ocr/device');
            const r = await readOnDevice(rec.blob, (f) => setBusy(`Reading ${label}… ${Math.round(f * 100)}%`));
            await setPageReadText(db, p.id, { text: r.text, origin: 'ocr', confidence: r.confidence, warnings: r.warnings });
          } else {
            const r = await readWithClaude(api, rec.blob);
            const confidence = r.readability === 'clear' ? 0.95 : r.readability === 'partly' ? 0.7 : 0.2;
            const warnings = [r.note, r.readability === 'unreadable' ? 'Claude could not read most of this page. Retake the photo closer and in good light.' : ''].filter(Boolean);
            await setPageReadText(db, p.id, { text: r.text, origin: 'ai', confidence, warnings });
          }
          if (job) await markPageForRegeneration(db, job.id, p.id);
          done++;
        } catch (e) {
          problems.push(`Page ${p.index}: ${(e as Error).message}`);
          if (reader === 'claude') { claudeStatus(api).then(setClaude); break; }
        }
      }
    } finally {
      setBusy(null);
      refresh();
    }
    if (done) toast(`Read ${done} page(s). Check the text, then process the pages to draft questions.`);
    if (problems.length) setError(problems.join(' '));
  }

  return (
    <section className="panel stack">
      <h2>Read text from photos</h2>
      <fieldset disabled={!!busy}>
        <legend className="sr-only">Reader</legend>
        <div className="choice-list reader-choice">
          <label><input type="radio" name="reader" checked={reader === 'device'} onChange={() => setReader('device')} /><span><strong>On this device</strong> (free). The photo stays on this device. Good for clear printed pages; weak on handwriting.</span></label>
          <label><input type="radio" name="reader" checked={reader === 'claude'} disabled={!claudeReady} onChange={() => setReader('claude')} /><span><strong>Claude AI</strong>. Much better with handwriting and messy photos. The page photo is sent to Anthropic to be read; nothing else is sent.
            {!account && <em className="muted"> Available when signed in on the PokerMans website.</em>}
            {account && claude && !claude.available && <em className="muted"> {claude.message}</em>}
            {account && !claude && <em className="muted"> Checking…</em>}
          </span></label>
        </div>
      </fieldset>
      <div className="row gap">
        {current?.imageBlobId && <button className="btn primary" disabled={!!busy} onClick={() => start([current])}>Read page {current.index}</button>}
        {needing.length > 0 && <button className="btn" disabled={!!busy} onClick={() => start(needing)}>Read all {needing.length} page(s) that need text</button>}
        {busy && <button className="btn danger" onClick={() => { stop.current = true; }}>Stop after this page</button>}
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p className="notice danger" role="alert">{error}</p>}
      <p className="small muted">Readers make mistakes. Check each page's text below before making questions from it.</p>
      {reader === 'claude' && consented && <p className="small muted">You agreed to send page photos to Claude on {showDate(settings.aiConsent[CLAUDE_READER_ID])}. You can withdraw this in Settings.</p>}

      {ask?.kind === 'consent' && (
        <Confirm title="Send page photos to Claude?" confirmLabel="Agree and read" onClose={() => setAsk(null)} onConfirm={async () => {
          await updateSettings({ aiConsent: { ...settings.aiConsent, [CLAUDE_READER_ID]: new Date().toISOString() } });
          const targets = ask.targets;
          setAsk(null);
          void run(targets);
        }}>
          <p>To read a page, PokerMans sends <strong>only the photo of that page</strong> to Anthropic, the company that makes Claude. Your name and the rest of your game are not sent.</p>
          <ul className="small">
            <li>Anthropic reads the page and sends the text back. Under its terms for this kind of use, it doesn't train its AI on what's sent. It may keep it for a short time for safety checks.</li>
            <li>The text comes back into your game, where you can check and correct it.</li>
            <li>Each page costs the person who runs PokerMans a few cents, within a monthly limit they set.</li>
          </ul>
          <p className="small">You can withdraw this any time in Settings. Reading on this device keeps working either way.</p>
        </Confirm>
      )}
      {ask?.kind === 'overwrite' && (
        <Confirm title="Replace typed text?" confirmLabel="Replace" danger onClose={() => setAsk(null)} onConfirm={() => { const t = ask.targets; setAsk(null); void run(t); }}>
          <p>{ask.targets.filter((p) => p.textOrigin === 'manual' && p.text.trim()).map((p) => `Page ${p.index}`).join(', ')} already has text you typed or corrected. Reading the photo will replace it.</p>
        </Confirm>
      )}
    </section>
  );
}
