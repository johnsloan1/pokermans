import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { href } from '../../app/router';
import { browserApi } from '../../adapters/sync/api';
import { claudeStatus, readWithClaude, CLAUDE_READER_ID, type ClaudeStatus } from '../../adapters/ocr/claude';
import { claudeWriter, CLAUDE_PROMPT_VERSION, CLAUDE_WRITER_ID } from '../../adapters/ai/claude';
import { mockProvider, MOCK_PROMPT_VERSION } from '../../adapters/ai/mock';
import { buildStudyMaterial, countGenerated, startOver, type BuildResult, type PageReader } from '../../adapters/autoBuild';
import { Confirm } from '../../components/ui';
import type { Source } from '../../domain/sources/types';

const api = browserApi();
type Writer = 'claude' | 'device';

const deviceReader: PageReader = async (image, onProgress) => {
  const { readOnDevice } = await import('../../adapters/ocr/device');
  const r = await readOnDevice(image, onProgress);
  return { text: r.text, origin: 'ocr', confidence: r.confidence, warnings: r.warnings };
};
const claudeReader: PageReader = async (image) => {
  const r = await readWithClaude(api, image);
  const confidence = r.readability === 'clear' ? 0.95 : r.readability === 'partly' ? 0.7 : 0.2;
  const warnings = [r.note, r.readability === 'unreadable' ? 'Claude could not read most of this page. Retake the photo closer and in good light.' : ''].filter(Boolean);
  return { text: r.text, origin: 'ai', confidence, warnings };
};

/**
 * "Make study material": one button (or automatic right after an upload) that reads
 * the pages, writes questions and puts them into play. Claude is used when the
 * player is signed in, it's set up, and they've agreed; otherwise the on-device
 * generator (not AI) is used and labelled as such.
 */
export function BuildPanel({ source, auto, onDone }: { source: Source; auto: boolean; onDone?: () => void }) {
  const { db, settings, updateSettings, refresh, account } = useApp();
  const [claude, setClaude] = useState<ClaudeStatus | null>(null);
  const [writer, setWriter] = useState<Writer | null>(null);
  const [reviewFirst, setReviewFirst] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<(BuildResult & { writer: Writer }) | null>(null);
  const [askConsent, setAskConsent] = useState(false);
  const [askRestart, setAskRestart] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const started = useRef(false);

  const consented = !!settings.aiConsent[CLAUDE_WRITER_ID];
  const claudeReady = !!account && claude?.available === true;

  useEffect(() => {
    if (!account) { setClaude({ available: false, reason: 'signed_out', message: 'Available when signed in on the PokerMans website.' }); return; }
    claudeStatus(api).then(setClaude);
  }, [account]);
  useEffect(() => { if (claude && writer === null) setWriter(claude.available ? 'claude' : 'device'); }, [claude, writer]);

  // Right after an upload: start on its own (asking first if Claude hasn't been agreed to yet).
  useEffect(() => {
    if (!auto || started.current || !claude || writer === null) return;
    started.current = true;
    if (writer === 'claude' && !consented) setAskConsent(true);
    else void run(writer);
  }, [auto, claude, writer]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(w: Writer) {
    setResult(null);
    abort.current = new AbortController();
    setBusy('Starting…');
    try {
      const useClaude = w === 'claude';
      const r = await buildStudyMaterial(db, source.id, {
        writer: useClaude ? claudeWriter(api) : mockProvider,
        promptVersion: useClaude ? CLAUDE_PROMPT_VERSION : MOCK_PROMPT_VERSION,
        reader: useClaude && settings.aiConsent[CLAUDE_READER_ID] ? claudeReader : deviceReader,
        fallbackReader: deviceReader,
        reviewFirst,
        signal: abort.current.signal,
        onProgress: setBusy,
      });
      setResult({ ...r, writer: w });
    } catch (e) {
      setResult({ ready: 0, needsLook: 0, pagesUsed: 0, pagesWithoutText: [], replaced: 0, notes: [(e as Error).message], cancelled: false, writer: w });
    } finally {
      setBusy(null);
      refresh();
      onDone?.();
    }
  }

  function start() {
    if (!writer) return;
    if (writer === 'claude' && !consented) { setAskConsent(true); return; }
    void run(writer);
  }

  const unitStudy = `study?kind=units&unit=${encodeURIComponent(source.unitId)}&activity=review`;

  return (
    <section className="panel stack build-panel" aria-labelledby="build-h">
      <h2 id="build-h">Make study material</h2>
      {!busy && !result && (
        <>
          <p className="small">Reads the pages, writes practice questions from them and gets them ready to study, all in one go.</p>
          <fieldset>
            <legend className="sr-only">Who writes the questions</legend>
            <div className="choice-list reader-choice">
              <label><input type="radio" name="writer" checked={writer === 'claude'} disabled={!claudeReady} onChange={() => setWriter('claude')} /><span><strong>Claude AI</strong> (best). Writes flashcards, multiple choice, true/false, fill-in-the-blank and short-answer questions covering the whole guide. The page text (and page photos that still need reading) is sent to Anthropic; nothing else.
                {claude && !claude.available && <em className="muted"> {claude.message}</em>}
                {!claude && <em className="muted"> Checking…</em>}
              </span></label>
              <label><input type="radio" name="writer" checked={writer === 'device'} onChange={() => setWriter('device')} /><span><strong>On this device</strong> (free, <strong>not AI</strong>). A simple pattern-matcher makes rough fill-in-the-blank and definition cards. Nothing is sent anywhere.</span></label>
            </div>
          </fieldset>
          <label className="row gap small" style={{ fontWeight: 500 }}><input type="checkbox" checked={reviewFirst} onChange={(e) => setReviewFirst(e.target.checked)} /> Let me look over the questions before they count</label>
          <div className="row gap">
            <button className="btn primary big" disabled={!writer} onClick={start}>Make study material</button>
            <button className="btn" onClick={async () => setAskRestart(await countGenerated(db, source.id))}>Start over…</button>
          </div>
        </>
      )}
      {busy && (
        <div className="row gap">
          <p role="status" style={{ margin: 0 }}>{busy}</p>
          <button className="btn danger" onClick={() => abort.current?.abort()}>Stop</button>
        </div>
      )}
      {result && !busy && (
        <div className="stack">
          {result.ready > 0 && <p className="build-ready"><strong>Ready to study: {result.ready} question{result.ready === 1 ? '' : 's'}</strong> from {result.pagesUsed} page{result.pagesUsed === 1 ? '' : 's'}.{result.writer === 'device' && ' Made on this device by the pattern-matcher (not AI), so expect some rough ones.'}{result.replaced > 0 && ` They replace ${result.replaced} earlier on-device question${result.replaced === 1 ? '' : 's'}.`}</p>}
          {result.ready === 0 && result.needsLook === 0 && !result.cancelled && <p className="notice">No new questions this time.{result.pagesUsed === 0 ? ' No page had readable text yet.' : ' Every page was already done.'}</p>}
          {result.cancelled && <p className="notice small">Stopped. Pages already done are kept; press the button again to carry on.</p>}
          <div className="row gap">
            {result.ready > 0 && <a className="btn primary big" href={href(unitStudy)}>Study now</a>}
            {result.needsLook > 0 && <a className="btn" href={href(`review/${source.unitId}`)}>{reviewFirst ? `Look over ${result.needsLook} question(s)` : `${result.needsLook} question(s) need a quick look (optional)`}</a>}
            <a className="btn" href={href(`library/unit/${source.unitId}`)}>See all questions</a>
            <button className="btn" onClick={() => setResult(null)}>Make more</button>
          </div>
          {result.pagesWithoutText.length > 0 && <p className="notice small">Page{result.pagesWithoutText.length > 1 ? 's' : ''} {result.pagesWithoutText.join(', ')} still {result.pagesWithoutText.length > 1 ? 'have' : 'has'} no text. Pick the page below and type or correct its text, then make study material again.</p>}
          {result.notes.length > 0 && <details><summary className="small">Notes ({result.notes.length})</summary><ul className="small">{result.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></details>}
        </div>
      )}

      {askRestart !== null && (
        <Confirm title="Start over with this guide?" confirmLabel={`Remove ${askRestart} and make new ones`} danger onClose={() => setAskRestart(null)} onConfirm={async () => {
          await startOver(db, source.id);
          setAskRestart(null);
          refresh();
          if (writer === 'claude' && !consented) { setAskConsent(true); return; }
          setResult(null);
          void run(writer ?? "device");
        }}>
          <p>This removes the <strong>{askRestart}</strong> question{askRestart === 1 ? '' : 's'} made automatically from this guide (drafts, ready ones and reported ones), then makes a fresh set with {writer === 'claude' ? 'Claude' : 'the on-device generator (not AI)'}.</p>
          <p className="small">Questions you edited or wrote yourself stay, and so does your practice history. Removed questions are archived, not erased.</p>
        </Confirm>
      )}
      {askConsent && (
        <Confirm title="Use Claude for your study guide?" confirmLabel="Agree and make questions" onClose={() => { setAskConsent(false); setWriter('device'); }} onConfirm={async () => {
          const now = new Date().toISOString();
          await updateSettings({ aiConsent: { ...settings.aiConsent, [CLAUDE_WRITER_ID]: now, [CLAUDE_READER_ID]: settings.aiConsent[CLAUDE_READER_ID] ?? now } });
          setAskConsent(false);
          void run('claude');
        }}>
          <p>To write your questions, PokerMans sends <strong>the text of these pages</strong> (and photos of pages that still need reading) to Anthropic, the company that makes Claude. Your name and the rest of your game are not sent.</p>
          <ul className="small">
            <li>Under its terms for this kind of use, Anthropic doesn't train its AI on what's sent. It may keep it for a short time for safety checks.</li>
            <li>Claude can make mistakes. Each question shows the line from your guide it came from, and questions that fail the automatic checks are kept aside.</li>
            <li>It costs the person who runs PokerMans a few cents per page, within a monthly limit they set.</li>
          </ul>
          <p className="small">Choose Cancel to pick the on-device generator (not AI) instead. You can withdraw this any time in Settings.</p>
        </Confirm>
      )}
    </section>
  );
}
