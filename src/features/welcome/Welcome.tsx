import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { href, navigate } from '../../app/router';
import { ACCEPT_FILES } from '../../adapters/document/readFiles';
import { FIRST_ROUND } from '../../adapters/quickStart';
import { browserApi } from '../../adapters/sync/api';
import { claudeStatus } from '../../adapters/ocr/claude';
import { startFirstUpload, useFirstUpload, clearFirstUpload } from './firstUpload';
import { HostSprite } from '../../components/Host';

const SUGGESTED = ['Math', 'Science', 'History', 'English', 'Spanish'];

/** Progress of the quick upload, for the welcome page and the home screen. */
export function FirstUploadProgress({ compact }: { compact?: boolean }) {
  const s = useFirstUpload();
  if (!s) return null;
  if (s.error) return (
    <div className="notice warn" role="alert">
      <p>{s.error}</p>
      <div className="row gap-sm">
        {s.sourceId && <a className="btn small" href={href(`source/${s.sourceId}`)}>Look at the pages</a>}
        <button className="btn small" onClick={clearFirstUpload}>Try again</button>
      </div>
    </div>
  );
  if (!s.running) return compact ? null : <p className="notice info">{s.ready} {s.subject} questions ready.</p>;
  const n = Math.min(s.ready ?? 0, FIRST_ROUND);
  if (compact) return <p className="notice info" aria-live="polite">Still writing {s.subject} questions in the background: {s.ready ?? 0} ready so far.</p>;
  return (
    <div className="welcome-progress" aria-live="polite">
      <p className="welcome-count"><strong>{n}</strong> of {FIRST_ROUND} cards ready</p>
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={FIRST_ROUND} aria-valuenow={n}><span style={{ width: `${(n / FIRST_ROUND) * 100}%` }} /></div>
      <p className="muted">{s.message}</p>
      <p className="small muted">{s.byClaude ? 'Claude is writing your flashcards.' : 'The on-device question maker (not AI) is writing your flashcards.'} Your first round starts as soon as {FIRST_ROUND} are ready; the rest keep coming while you play.</p>
    </div>
  );
}

/**
 * The first thing a new player sees: one sign, one button. The button asks only
 * "What subject?", then takes photos or files and goes straight into a 5-card round.
 */
export function Welcome() {
  const { db, account, settings, updateSettings, refresh } = useApp();
  const job = useFirstUpload();
  const [step, setStep] = useState<'sign' | 'subject'>('sign');
  const [subject, setSubject] = useState('');
  const files = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [claude, setClaude] = useState<boolean | null>(null);
  useEffect(() => { if (account) claudeStatus(browserApi()).then((c) => setClaude(c.available)); else setClaude(false); }, [account]);
  const go = (list: FileList | null) => {
    if (!list?.length || !subject.trim()) return;
    void startFirstUpload(subject.trim(), Array.from(list), { db, signedIn: !!account, settings, updateSettings, refresh, onRound: (id) => navigate(`session/${id}`) });
  };

  if (job && (job.running || job.error)) {
    return (
      <section className="welcome panel" aria-labelledby="welcome-h">
        <HostSprite humanId="HUMAN-ASH" pose="explain" className="welcome-host" />
        <h1 id="welcome-h">Getting your {job.subject} cards ready…</h1>
        <FirstUploadProgress />
      </section>
    );
  }

  if (step === 'sign') {
    return (
      <section className="welcome panel" aria-labelledby="welcome-h">
        <HostSprite humanId="HUMAN-ASH" pose="welcome" className="welcome-host" />
        <h1 id="welcome-h" className="welcome-sign">Welcome! <span>Study to win cards and booster packs!</span></h1>
        <button className="btn primary huge" onClick={() => setStep('subject')}>⇪ Upload study material</button>
      </section>
    );
  }

  return (
    <section className="welcome panel" aria-labelledby="welcome-h">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (subject.trim()) files.current?.click(); }}>
        <label htmlFor="welcome-subject"><h1 id="welcome-h">What subject?</h1></label>
        <input id="welcome-subject" className="input huge-input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Science" autoFocus autoComplete="off" maxLength={60} />
        <div className="row gap-sm wrap">{SUGGESTED.map((s) => <button key={s} type="button" className={`chip-btn ${subject === s ? 'on' : ''}`} onClick={() => setSubject(s)}>{s}</button>)}</div>
        <div className="row gap wrap">
          <button type="button" className="btn primary big" disabled={!subject.trim()} onClick={() => camera.current?.click()}>📷 Take photos</button>
          <button type="button" className="btn big" disabled={!subject.trim()} onClick={() => files.current?.click()}>📄 Choose files</button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { go(e.target.files); e.target.value = ''; }} />
        <input ref={files} type="file" accept={ACCEPT_FILES} multiple hidden onChange={(e) => { go(e.target.files); e.target.value = ''; }} />
        <p className="small muted">Study guides, notes, worksheets, slides or photos of pages. You can sort them into units and add test dates later.</p>
        {claude === null ? null : claude
          ? <p className="small muted">Claude, an AI made by Anthropic, reads the pages and writes your questions. Only the pages are sent to Anthropic, not your name or your game, and they aren't used to train its AI.</p>
          : <p className="small muted">Questions are made on this device (not AI).{account ? '' : ' Sign in on the PokerMans website to have Claude write them.'}</p>}
        <button type="button" className="link-btn small" onClick={() => setStep('sign')}>Back</button>
      </form>
    </section>
  );
}
