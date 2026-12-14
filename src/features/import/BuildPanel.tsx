import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { href, navigate } from '../../app/router';
import { afterBuild, starterRound, FIRST_ROUND } from '../../adapters/quickStart';
import { describePacks, pictureCards, withPictures } from '../../adapters/pictures';
import { reportBackground } from '../welcome/firstUpload';
import { browserApi } from '../../adapters/sync/api';
import { claudeStatus, CLAUDE_READER_ID, type ClaudeStatus } from '../../adapters/ocr/claude';
import { claudeReader, deviceReader } from '../../adapters/readers';
import { claudeWriter, CLAUDE_PROMPT_VERSION, CLAUDE_WRITER_ID } from '../../adapters/ai/claude';
import { mockProvider, MOCK_PROMPT_VERSION } from '../../adapters/ai/mock';
import { buildStudyMaterial, countGenerated, startOver, type BuildProgress, type BuildResult } from '../../adapters/autoBuild';
import { Confirm } from '../../components/ui';
import type { Source } from '../../domain/sources/types';

const api = browserApi();
type Writer = 'claude' | 'device';

/**
 * "Make study material": one button (or automatic right after an upload) that reads
 * the pages, writes questions and puts them into play. Claude is used when the
 * player is signed in, it's set up, and they've agreed; otherwise the on-device
 * generator (not AI) is used and labelled as such.
 */
export function BuildPanel({ source, auto, pageCount, onDone }: { source: Source; auto: boolean; pageCount: number; onDone?: () => void }) {
  const { db, settings, updateSettings, refresh, account, toast } = useApp();
  const [claude, setClaude] = useState<ClaudeStatus | null>(null);
  const [writer, setWriter] = useState<Writer | null>(null);
  const [reviewFirst, setReviewFirst] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<(BuildResult & { writer: Writer }) | null>(null);
  const [askConsent, setAskConsent] = useState(false);
  const [askRestart, setAskRestart] = useState<number | null>(null);
  const [step, setStep] = useState<(BuildProgress & { since: number; writer: Writer; photos: number }) | null>(null);
  const [overlay, setOverlay] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { if (!busy) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [busy]);
  const abort = useRef<AbortController | null>(null);
  const started = useRef(false);

  const [subjectId, setSubjectId] = useState<string | null>(null);
  useEffect(() => { void db.get('units', source.unitId).then((u) => setSubjectId((u as { subjectId: string } | undefined)?.subjectId ?? null)); }, [db, source.unitId]);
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
    setOverlay(true);
    setStep(null);
    try {
      const useClaude = w === 'claude';
      // Right after an upload: jump into a 5-card flashcard round as soon as 5 cards
      // are ready; the rest keep being written in the background (shown on Headquarters).
      const jump = auto && !reviewFirst;
      const unit = (await db.get('units', source.unitId)) as { name: string; subjectId: string } | undefined;
      const subj = unit ? ((await db.get('subjects', unit.subjectId)) as { name: string } | undefined) : undefined;
      const label = subj?.name ?? unit?.name ?? 'your';
      let roundId: string | null = null;
      let starting: Promise<void> = Promise.resolve();
      const go = async (ids: string[]) => {
        if (roundId || !ids.length) return;
        roundId = (await starterRound(db, source.unitId, ids)).id;
        refresh();
        reportBackground({ running: true, subject: label, byClaude: useClaude, ready: ids.length, sessionId: roundId, message: 'Writing the rest of your cards…' });
        navigate(`session/${roundId}`);
      };
      const r = await buildStudyMaterial(db, source.id, {
        onReady: jump ? (ids) => {
          if (roundId) reportBackground({ running: true, subject: label, byClaude: useClaude, ready: ids.length, sessionId: roundId, message: 'Writing the rest of your cards…' });
          else if (ids.length >= FIRST_ROUND) starting = starting.then(() => go(ids));
        } : undefined,
        writer: useClaude ? claudeWriter(api, { pictures: !!settings.aiConsent[CLAUDE_READER_ID] }) : mockProvider,
        promptVersion: useClaude ? CLAUDE_PROMPT_VERSION : MOCK_PROMPT_VERSION,
        reader: useClaude && settings.aiConsent[CLAUDE_READER_ID] ? claudeReader : deviceReader,
        fallbackReader: deviceReader,
        readMixed: useClaude && !!settings.aiConsent[CLAUDE_READER_ID],
        reviewFirst,
        signal: abort.current.signal,
        onProgress: setBusy,
        onStep: (p) => setStep((prev) => ({ ...p, writer: w, photos: p.stage === 'reading' ? p.total : prev?.photos ?? 0, since: prev && prev.stage === p.stage ? prev.since : Date.now() })),
      });
      await starting;
      // Fewer than 5 cards in all: start with what there is.
      const pictureCount = r.pictures.reduce((n, p) => n + p.count, 0);
      if (jump && !roundId && r.ready + pictureCount > 0) {
        const qs = (await db.getAll('questions')) as { id: string; status: string; sourceRefs?: { sourceId: string }[] }[];
        const mine = qs.filter((q) => q.status === 'approved' && q.sourceRefs?.some((x) => x.sourceId === source.id)).map((q) => q.id);
        const pics = await pictureCards(db, r.pictures);
        await go(mine.length >= 3 ? withPictures(mine, pics) : [...mine, ...pics]);
      }
      if (roundId) reportBackground({ running: false, subject: label, byClaude: useClaude, ready: r.ready + pictureCount, sessionId: roundId, stage: 'done', message: `${r.ready + pictureCount} questions ready.` });
      if (r.pictures.length) toast(`Picture practice in this unit: ${describePacks(r.pictures)}`);
      const extra = afterBuild(r);
      if (jump && extra) toast(extra);
      setResult({ ...r, writer: w });
    } catch (e) {
      setResult({ ready: 0, needsLook: 0, pagesUsed: 0, pagesWithoutText: [], replaced: 0, pictures: [], notes: [(e as Error).message], cancelled: false, writer: w });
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

  const unitStudy = result?.units?.length && subjectId ? `study?kind=subject&subject=${encodeURIComponent(subjectId)}&activity=review` : `study?kind=units&unit=${encodeURIComponent(source.unitId)}&activity=review`;

  return (
    <section className="panel stack build-panel" aria-labelledby="build-h">
      <h2 id="build-h">Make study material</h2>
      {!busy && !result && (
        <>
          {source.waiting && <p className="notice info small">{afterBuild({ waiting: source.waiting })}</p>}
          <p className="small">Reads the pages, writes practice questions from them and gets them ready to study, all in one go.</p>
          <fieldset>
            <legend className="sr-only">Who writes the questions</legend>
            <div className="choice-list reader-choice">
              <label><input type="radio" name="writer" checked={writer === 'claude'} disabled={!claudeReady} onChange={() => setWriter('claude')} /><span><strong>Claude AI</strong> (best). Writes flashcards, multiple choice, true/false, fill-in-the-blank and short-answer questions covering the whole guide. The page text (and pictures of scanned pages and pages with graphs, tables or review questions) is sent to Anthropic; nothing else.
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
          <button className="btn" onClick={() => setOverlay(true)}>Show progress</button>
        </div>
      )}
      {overlay && (busy || result) && (
        <div className="build-overlay" role="dialog" aria-modal="true" aria-labelledby="bo-h">
          <div className="build-card stack">
            {busy ? (
              <>
                <h2 id="bo-h">Making your study material…</h2>
                <p><strong>Please wait — you don't need to do anything.</strong> {timeLeft(step, pageCount)} Keep this page open; the next step opens here when it's done.</p>
                <ol className="build-steps">
                  {stepRow('Read the pages', step, 'reading', step?.photos ? `${Math.min(step.stage === 'reading' ? step.done + 1 : step.photos, step.photos)} of ${step.photos} photo${step.photos === 1 ? '' : 's'}` : 'text already there')}
                  {stepRow(writer === 'claude' || step?.writer === 'claude' ? 'Claude writes the questions' : 'Write the questions (on this device)', step, 'writing', step?.stage === 'writing' ? `${step.done} of ${step.total} page${step.total === 1 ? '' : 's'} done` : '')}
                  {stepRow('Check them and get them ready', step, 'finishing', '')}
                </ol>
                <div className="progress-line" aria-hidden="true"><div style={{ width: `${overall(step)}%` }} /></div>
                <p className="small muted" role="status">{busy}</p>
                <div className="row gap"><button className="btn danger" onClick={() => abort.current?.abort()}>Stop</button></div>
              </>
            ) : result && (
              <>
                <h2 id="bo-h">{result.ready > 0 ? 'Ready to study!' : result.cancelled ? 'Stopped' : result.needsLook > 0 ? 'Questions are waiting for you' : 'Done'}</h2>
                {result.ready > 0 && <p><strong>{result.ready} question{result.ready === 1 ? '' : 's'}</strong> from {result.pagesUsed} page{result.pagesUsed === 1 ? '' : 's'}.{result.writer === 'device' && ' Made on this device by the pattern-matcher (not AI), so expect some rough ones.'}</p>}
                {result.ready === 0 && result.needsLook === 0 && !result.cancelled && <p>No new questions this time.{result.pagesUsed === 0 ? ' No page had readable text yet.' : ' Every page was already done.'}</p>}
                {result.notes.length > 0 && result.ready === 0 && <p className="notice small">{result.notes[0]}</p>}
                <div className="row gap">
                  {result.ready > 0 && <a className="btn primary big" autoFocus href={href(unitStudy)}>Start studying</a>}
                  {result.needsLook > 0 && <a className="btn" href={href(`review/${source.unitId}`)}>{reviewFirst ? `Look over ${result.needsLook} question(s)` : `${result.needsLook} need a quick look (optional)`}</a>}
                  <button className="btn" onClick={() => setOverlay(false)}>Stay on this page</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {result && !busy && (
        <div className="stack">
          {result.ready > 0 && <p className="build-ready"><strong>Ready to study: {result.ready} question{result.ready === 1 ? '' : 's'}</strong> from {result.pagesUsed} page{result.pagesUsed === 1 ? '' : 's'}.{result.writer === 'device' && ' Made on this device by the pattern-matcher (not AI), so expect some rough ones.'}{result.replaced > 0 && ` They replace ${result.replaced} earlier on-device question${result.replaced === 1 ? '' : 's'}.`}</p>}
          {result.ready === 0 && result.needsLook === 0 && !result.cancelled && <p className="notice">No new questions this time.{result.pagesUsed === 0 ? ' No page had readable text yet.' : ' Every page was already done.'}</p>}
          {result.pictures.length > 0 && <p className="notice info small">Picture practice in this unit: {describePacks(result.pictures)}. It’s mixed into your study rounds; see below to remove any.</p>}
          {afterBuild(result) && <p className="notice info small">{afterBuild(result)}</p>}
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
          <p>To write your questions, PokerMans sends <strong>the text of these pages</strong> (and pictures of pages that are scanned or have graphs, tables or review questions) to Anthropic, the company that makes Claude. Your name and the rest of your game are not sent.</p>
          <ul className="small">
            <li>Under its terms for this kind of use, Anthropic doesn't train its AI on what's sent. It may keep it for a short time for safety checks.</li>
            <li>Claude can make mistakes. Each question shows where in your guide it came from. If a review question’s answer isn’t in your notes, Claude answers it from what Texas classes at that grade teach and says so. Questions that fail the automatic checks are kept aside.</li>
            <li>It costs the person who runs PokerMans a few cents per page, within a monthly limit they set.</li>
          </ul>
          <p className="small">Choose Cancel to pick the on-device generator (not AI) instead. You can withdraw this any time in Settings.</p>
        </Confirm>
      )}
    </section>
  );
}

type StepState = (BuildProgress & { since: number; writer: Writer; photos: number }) | null;
const ORDER = ['reading', 'writing', 'finishing'] as const;

function stepRow(label: string, step: StepState, stage: BuildProgress['stage'], detail: string) {
  const at = step ? ORDER.indexOf(step.stage) : 0;
  const me = ORDER.indexOf(stage);
  const state = me < at ? 'done' : me === at ? 'now' : 'later';
  return <li className={`build-step ${state}`}><span aria-hidden="true">{state === 'done' ? '✓' : state === 'now' ? '⏳' : '•'}</span> {label}{state === 'now' && detail ? <span className="muted small"> · {detail}</span> : null}{state === 'done' ? <span className="sr-only"> (done)</span> : null}</li>;
}

function overall(step: StepState): number {
  if (!step) return 2;
  const frac = step.total ? step.done / step.total : 0;
  return step.stage === 'reading' ? 5 + 25 * frac : step.stage === 'writing' ? 30 + 65 * frac : 97;
}

/** Rough time left, from how fast this run has gone so far (or typical speeds before that). */
function timeLeft(step: StepState, pageCount: number): string {
  if (!step) return 'This usually takes a minute or two.';
  const claude = step.writer === 'claude';
  const perPage = { reading: claude ? 12 : 20, writing: claude ? 12 : 0.3 };
  const elapsed = (Date.now() - step.since) / 1000;
  const rate = (stage: 'reading' | 'writing') => (step.stage === stage && step.done > 0 ? elapsed / step.done : perPage[stage]);
  let secs = 0;
  if (step.stage === 'reading') secs = (step.total - step.done) * rate('reading') + pageCount * perPage.writing;
  else if (step.stage === 'writing') secs = Math.max(0, (step.total - step.done) * rate('writing') - (step.done === 0 ? Math.min(elapsed, 30) : 0));
  else return 'Almost done.';
  if (secs < 20) return 'Almost done.';
  if (secs < 60) return 'Less than a minute left.';
  const m = Math.round(secs / 60);
  return `About ${m} minute${m === 1 ? '' : 's'} left.`;
}
