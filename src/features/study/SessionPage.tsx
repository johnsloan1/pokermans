import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store';
import { navigate, href } from '../../app/router';
import * as repo from '../../adapters/storage/repo';
import { getPage } from '../../adapters/storage/queries';
import { currentQuestionId, displayPrompt, isFinished, progressOf } from '../../domain/study/session';
import { gradeDetail, QUIZ_MODES } from '../../domain/study/grading';
import { asChoiceQuestion, siblingsFor } from '../../domain/study/choices';
import { reportQuestion, REPORT_REASONS } from '../../adapters/reportQuestion';
import { claudeFixer, CLAUDE_WRITER_ID } from '../../adapters/ai/claude';
import { browserApi, sendToOwner } from '../../adapters/sync/api';
import { ACTIVITY_LABEL, isChoiceQuiz, type Attempt, type AttemptResult, type Question, type StudySession, type Unit } from '../../domain/study/types';
import type { LedgerEntry } from '../../domain/economy/rewards';
import type { SourcePage } from '../../domain/sources/types';
import { Modal } from '../../components/cards/CardInspect';
import { chickapuLine, ChickapuSays } from '../../components/Host';
import { RpCoin, useSound } from '../../components/ui';
import { AssetImage } from '../../components/art';
import { PackFigure, type Mark } from '../training/PackFigure';
import { itemOf } from '../../domain/training';
import { AnswerNote, PagePicture } from '../../components/AnswerNote';
import { usePack, PackLoading } from '../training/usePack';

type Phase = 'answer' | 'revealed' | 'selfcheck' | 'feedback';

/** Put-in-order questions: tap the things one at a time; tap a chosen one to take it (and what follows) back. */
function OrderTap({ choices, label, value, onChange }: { choices: string[]; label: (k: string) => string; value: string; onChange: (v: string) => void }) {
  const picked = value ? value.split('>') : [];
  return (
    <div className="stack">
      <p className="small muted" style={{ margin: 0 }}>Tap them one at a time, in order. Tap one again to take it back.</p>
      <div className="row gap" role="group" aria-label="Things to put in order">
        {choices.map((k) => {
          const n = picked.indexOf(k);
          return <button type="button" key={k} className={`btn ${n >= 0 ? 'primary' : ''}`} aria-pressed={n >= 0} onClick={() => onChange((n >= 0 ? picked.slice(0, n) : [...picked, k]).join('>'))}>{n >= 0 ? `${n + 1}. ` : ''}{label(k)}</button>;
        })}
      </div>
    </div>
  );
}

export function SessionPage({ sessionId }: { sessionId: string }) {
  const { db, refresh, settings, toast, catalog, account } = useApp();
  const sound = useSound();
  const [session, setSession] = useState<StudySession | null | undefined>();
  const [q, setQ] = useState<Question | null | undefined>(undefined); // undefined = loading, null = missing
  const [phase, setPhase] = useState<Phase>('answer');
  const figLoad = usePack(q?.figure?.packId);
  const [response, setResponse] = useState('');
  const [hint, setHint] = useState(false);
  const [where, setWhere] = useState('');
  const [last, setLast] = useState<{ attempt: Attempt; granted: LedgerEntry[]; correct: boolean | null } | null>(null);
  const [source, setSource] = useState<SourcePage | null>(null);
  const [busy, setBusy] = useState(false);
  const [others, setOthers] = useState<Question[]>([]);
  const [spelling, setSpelling] = useState(false);
  const [reporting, setReporting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Load (and reload after refresh): the session cursor is persisted, so this resumes exactly.
  useEffect(() => { db.get('sessions', sessionId).then((s) => setSession((s as StudySession) ?? null)); }, [db, sessionId]);
  const qid = session ? currentQuestionId(session) : null;
  useEffect(() => {
    if (!qid) { setQ(undefined); return; }
    setQ(undefined);
    (async () => {
      const x = (await db.get('questions', qid)) as Question | undefined;
      // Answers from the same subject: wrong choices for multiple choice, and known terms that aren't typos.
      let sib: Question[] = [];
      if (x) {
        const units = (await db.getAll('units')) as Unit[];
        const subj = units.find((u) => u.id === x.unitId)?.subjectId;
        const unitIds = new Set(units.filter((u) => u.subjectId === subj).map((u) => u.id));
        sib = siblingsFor(x, ((await db.getAll('questions')) as Question[]).filter((o) => unitIds.has(o.unitId)), units);
      }
      setOthers(sib);
      setQ(x ? (session && isChoiceQuiz(session.activity) ? asChoiceQuestion(x, sib) ?? x : x) : null);
      setPhase('answer'); setResponse(''); setHint(false); setLast(null); setSpelling(false);
      requestAnimationFrame(() => headingRef.current?.focus());
    })();
  }, [db, qid, session?.cursor]); // cursor too: a re-queued item can repeat the same id
  // "Subject · Unit" label, so mixed rounds (Everything, exams) say where each question is from.
  useEffect(() => {
    if (!q) { setWhere(''); return; }
    let live = true;
    (async () => {
      const u = (await db.get('units', q.unitId)) as { name: string; subjectId: string } | undefined;
      const s = u ? ((await db.get('subjects', u.subjectId)) as { name: string } | undefined) : undefined;
      if (live) setWhere(u ? `${s ? `${s.name} · ` : ''}${u.name}` : '');
    })();
    return () => { live = false; };
  }, [db, q]);
  useEffect(() => {
    // A removed/archived question is skipped silently rather than blocking the session.
    if (session && qid && q === null) { const next = { ...session, cursor: session.cursor + 1 }; db.put('sessions', next).then(() => setSession(next)); }
  }, [q, qid, session, db]);

  if (session === undefined) return null;
  if (session === null) return <div className="panel"><p>Session not found.</p><a href={href('study')}>Start a new one</a></div>;
  if (session.status !== 'active') { navigate(`results/${session.id}`); return null; }

  const finish = async () => {
    const r = await repo.endSession(db, session.id);
    if (r.bonus && !settings.hideRewards) toast(`Session bonus +${r.bonus.delta}`);
    refresh();
    navigate(`results/${session.id}`);
  };

  if (!qid) {
    return (
      <div className="study-card panel stack">
        <h1>That's the set!</h1>
        <button className="btn primary big" onClick={finish}>See results</button>
      </div>
    );
  }
  if (!q) return null;
  const question = q;

  const isFlash = session.activity === 'flashcards' || !QUIZ_MODES.has(q.mode);
  // Training Ground picture, if the question has one.
  const figPack = figLoad.pack ?? undefined;
  const figTpl = figPack?.templates.find((t: { id: string }) => t.id === q.figure!.templateId);
  const figKind = figTpl?.kind;
  const label = (key: string) => (figPack ? itemOf(figPack, key)?.label ?? key : key);
  const inOrder = (keys: string) => keys.split('>').map(label).join(' → ');
  const answerText = q.mode === 'locate' ? q.answerLabel ?? label(q.answer) : q.mode === 'order' ? q.answerLabel ?? inOrder(q.answer) : q.answer;
  const answered = phase === 'revealed' || phase === 'feedback';
  const figure = (() => {
    if (q.figure && !figPack) return <PackLoading id={q.figure.packId} failed={figLoad.pack === null} onRetry={figLoad.retry} />;
    if (!figPack || !q.figure) return null;
    if (q.mode === 'order') return answered ? <PackFigure key={q.id} pack={figPack} marks={Object.fromEntries(q.answer.split('>').map((k) => [k, 'answer' as const]))} /> : null; // it would give the order away
    const marks: Record<string, Mark> = {};
    if (answered && q.mode === 'locate') {
      if (isFlash ? !response || response === q.answer : last?.correct) marks[q.answer] = isFlash && !response ? 'answer' : 'right';
      else { if (response) marks[response] = 'wrong'; marks[q.answer] = 'answer'; }
    }
    const pickable = q.mode === 'locate' && phase === 'answer';
    return (
      <PackFigure
        key={q.id}
        pack={figPack}
        highlight={q.mode !== 'locate' && ((figTpl?.highlight ?? q.figure.highlight) || answered) ? q.figure.itemKey : null}
        showLabels={figKind === 'fact' || answered}
        onPick={pickable ? (k) => { setResponse(k); if (isFlash) setPhase('revealed'); } : undefined}
        selected={pickable ? response || null : null}
        marks={marks}
      />
    );
  })();
  const prog = progressOf(session);

  async function record(result: AttemptResult, origin: Attempt['gradingOrigin'], requeue: boolean, correct: boolean | null) {
    setBusy(true);
    try {
      const out = await repo.recordAttempt(db, { sessionId: session!.id, questionId: question.id, response, result, gradingOrigin: origin, assisted: hint, requeue });
      setLast({ attempt: out.attempt, granted: out.granted, correct });
      // The stored session has advanced; keep showing this question until "Next".
      refresh();
      if (correct) sound('good'); else if (correct === false) sound('soft');
      return out;
    } finally { setBusy(false); }
  }

  const next = () => advanceAfter();

  /** Flashcards: the rating is the last step; go straight on to the next card. */
  async function rateCard(result: AttemptResult, requeue: boolean, correct: boolean | null) {
    await record(result, 'self', requeue, correct); // points show in the sidebar total
    await advanceAfter();
  }

  async function submitQuiz() {
    const { outcome: g, spelling: typo } = gradeDetail(question, response, others.map((o) => o.answer));
    setSpelling(typo);
    if (g === 'needs_self_check') { setPhase('selfcheck'); return; }
    const ok = g === 'correct';
    await record(ok ? 'correct' : 'incorrect', 'deterministic', !ok, ok);
    if (session!.feedback === 'end') { await advanceAfter(); return; }
    setPhase('feedback');
  }

  async function advanceAfter() {
    const s = (await db.get('sessions', sessionId)) as StudySession;
    if (isFinished(s)) { await finish(); return; }
    setSession({ ...s });
  }

  async function sendReport(reason: string) {
    setReporting(false);
    const fixer = account && settings.aiConsent[CLAUDE_WRITER_ID] ? claudeFixer(browserApi()) : null;
    const id = question.id;
    const job = reportQuestion(db, id, reason, fixer);
    toast(question.origin.kind === 'ai' && fixer ? 'Reported. Claude is taking another look…' : 'Reported.');
    if (phase === 'answer') { await record('skipped', 'none', false, null); await advanceAfter(); }
    const out = await job;
    if (out.forOwner && account) {
      try {
        await sendToOwner(browserApi(), 'report', reason, out.forOwner);
        toast(`${out.message} Claude couldn’t fix it, so it was also sent to the person who runs PokerMans.`);
      } catch { toast(out.message); }
    } else toast(out.message);
    refresh();
  }

  async function showSource() {
    const ref = question.sourceRefs[0];
    if (ref) setSource((await getPage(db, ref.pageId)) ?? null);
  }

  const reward = last && !settings.hideRewards && last.granted.length > 0
    ? <span className="reward-tick"><RpCoin />+{last.granted.reduce((s, g) => s + g.delta, 0)} {last.granted.map((g) => g.label).join(', ')}</span> : null;

  return (
    <div className="study-card">
      <div className="row spread">
        <span className="small muted"><AssetImage catalog={catalog} assetId="SHARED-QUESTIONABALL" alt="" className="qball" eager fallback={null} />{ACTIVITY_LABEL[session.activity] ?? session.activity} · {prog.total === null ? `${prog.done} done (open-ended)` : `${prog.done + 1} of ${prog.total}`}{where && <span className="q-where">{where}</span>}</span>
        <div className="row gap">
          <button className="btn ghost" onClick={() => navigate('')}>Pause</button>
          <button className="btn" onClick={finish}>End session</button>
        </div>
      </div>
      {prog.total !== null && <div className="progress-line" aria-hidden="true"><div style={{ width: `${(prog.done / Math.max(prog.total, 1)) * 100}%` }} /></div>}

      <section className="panel stack" aria-live="polite">
        {isFlash ? (
          <>
            {/* ---------- Flashcard: front, tap to flip, back ---------- */}
            <button type="button" className={`flashcard ${phase === 'revealed' ? 'is-flipped' : ''}`} onClick={() => { if (phase === 'answer') setPhase('revealed'); }} aria-label={phase === 'answer' ? 'Flashcard front. Tap to flip.' : 'Flashcard back'} disabled={phase !== 'answer'}>
              <span className="flashcard-side">{phase === 'answer' ? 'Front' : 'Back'}</span>
              {phase === 'answer'
                ? <h1 className="prompt" tabIndex={-1} ref={headingRef}>{displayPrompt(q)}</h1>
                : <span className="flashcard-back"><span className="flashcard-answer">{answerText}</span>{q.rationale && <span className="small flashcard-why">{q.rationale}</span>}<AnswerNote q={q} /><span className="small muted flashcard-front-again">{displayPrompt(q)}</span></span>}
              {phase === 'answer' && <span className="small muted flashcard-tap">{q.mode === 'locate' ? 'Tap your answer on the picture, or tap the card to flip it' : 'Tap the card to flip it'}</span>}
            </button>
            {q.pagePicture && <PagePicture key={q.id} pageId={q.pagePicture} />}
            {figure}
            {hint && q.hint && <p className="notice small">Hint: {q.hint}</p>}
            {phase === 'answer' && (
              <div className="row gap">
                <button className="btn primary big" onClick={() => setPhase('revealed')}>Reveal</button>
                {q.hint && !hint && <button className="btn" onClick={() => setHint(true)}>Hint</button>}
              </div>
            )}
            {phase === 'revealed' && (
              <div className="row gap flashcard-rate" role="group" aria-label="How did you do?">
                <button className="btn big good" disabled={busy || !!last} onClick={() => rateCard('self_known', false, true)}>Got it!</button>
                <button className="btn big" disabled={busy || !!last} onClick={() => rateCard('self_unsure', true, null)}>Unsure</button>
                <button className="btn big miss" disabled={busy || !!last} onClick={() => rateCard('self_missed', true, false)}>Missed it!</button>
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="prompt" tabIndex={-1} ref={headingRef}>{displayPrompt(q)}</h1>
            {q.pagePicture && <PagePicture key={q.id} pageId={q.pagePicture} />}
            {figure}
            {q.mode === 'locate' && phase === 'answer' && <p className="small muted">{response ? `Selected: ${label(response)}. Press Check, or click another.` : 'Click your answer on the picture.'}</p>}
            {hint && q.hint && <p className="notice small">Hint: {q.hint}</p>}
          </>
        )}

        {/* ---------- Quiz ---------- */}
        {!isFlash && phase === 'answer' && (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); if (response.trim()) submitQuiz(); }}>
            {q.mode === 'mcq' && (
              <div className="mcq" role="radiogroup" aria-label="Choices">
                {(q.choices ?? []).map((c, i) => (
                  <button type="button" key={i} className="btn" role="radio" aria-checked={response === c} aria-pressed={response === c} onClick={() => setResponse(c)}>{String.fromCharCode(65 + i)}. {c}</button>
                ))}
              </div>
            )}
            {q.mode === 'tf' && (
              <div className="mcq" role="radiogroup" aria-label="True or false">
                {['true', 'false'].map((c) => <button type="button" key={c} className="btn" role="radio" aria-checked={response === c} aria-pressed={response === c} onClick={() => setResponse(c)}>{c === 'true' ? 'True' : 'False'}</button>)}
              </div>
            )}
            {(q.mode === 'short' || q.mode === 'cloze') && (
              <div><label htmlFor="ans">Your answer</label><input id="ans" autoComplete="off" value={response} onChange={(e) => setResponse(e.target.value)} /></div>
            )}
            {q.mode === 'order' && <OrderTap choices={q.choices ?? []} label={label} value={response} onChange={setResponse} />}
            <div className="row gap">
              <button className="btn primary" disabled={!response.trim() || busy || (q.mode === 'order' && response.split('>').length < (q.choices?.length ?? 0))}>Check</button>
              {q.hint && !hint && <button type="button" className="btn" onClick={() => setHint(true)}>Hint</button>}
              <button type="button" className="btn" disabled={busy} onClick={async () => { await record('dont_know', 'none', true, false); if (session.feedback === 'end') await advanceAfter(); else setPhase('feedback'); }}>I don't know</button>
            </div>
          </form>
        )}
        {!isFlash && phase === 'selfcheck' && (
          <div className="stack">
            <div className="answer-box neutral"><strong>Expected:</strong> {q.answer}<br /><strong>You wrote:</strong> {response}<br /><AnswerNote q={q} /></div>
            <p>This answer is too open for automatic marking. Did yours match?</p>
            <div className="row gap">
              <button className="btn" onClick={async () => { await record('correct', 'self', false, true); setPhase('feedback'); }}>Yes, close enough</button>
              <button className="btn" onClick={async () => { await record('incorrect', 'self', true, false); setPhase('feedback'); }}>No</button>
            </div>
          </div>
        )}
        {!isFlash && phase === 'feedback' && last && (
          <div className="stack">
            <div className={`answer-box ${last.correct ? '' : 'wrong'}`}>
              <strong>{last.correct ? '✓ Correct' : last.attempt.result === 'dont_know' ? 'Here it is' : '✗ Not quite'}</strong>
              {last.correct && spelling && <p className="small">Close enough! It's spelled <strong>{answerText}</strong>.</p>}
              {!last.correct && <p>Correct answer: <strong>{answerText}</strong>{response && last.attempt.result !== 'dont_know' ? <> (you answered “{q.mode === 'locate' ? label(response) : q.mode === 'order' ? inOrder(response) : response}”)</> : null}</p>}
              {q.rationale && <p className="small">{q.rationale}</p>}
              <AnswerNote q={q} />
              {!last.correct && !settings.plainStudy && settings.hostChatter && <ChickapuSays mood="confused" line={chickapuLine('incorrect', last.attempt.id.charCodeAt(3))} />}
            </div>
            {!last.correct && last.attempt.result === 'incorrect' && (
              <button className="link-btn small" onClick={async () => { const g = await repo.overrideGrade(db, last.attempt.id); setLast({ ...last, correct: true }); refresh(); toast(g.length ? 'Marked correct. Thanks for checking.' : 'Marked correct.'); }}>I was right: mark correct</button>
            )}
            <div className="row gap spread">{reward}<button className="btn primary" onClick={next} autoFocus>Next</button></div>
          </div>
        )}

        <div className="row gap small" style={{ borderTop: '1px solid #eee5cc', paddingTop: 8 }}>
          {phase === 'answer' && <button className="btn ghost" disabled={busy} onClick={async () => { await record('skipped', 'none', false, null); await advanceAfter(); }}>Skip</button>}
          {q.sourceRefs.length > 0 && <button className="btn ghost" onClick={showSource}>Show source</button>}
          <button className="btn ghost" onClick={() => setReporting(true)} title="Take this question out of practice and have it fixed">Report question</button>
        </div>
      </section>

      {reporting && (
        <Modal title="What's wrong with this question?" onClose={() => setReporting(false)}>
          <p className="small">It leaves practice right away. {q.origin.kind === 'ai' ? 'Claude then looks at it again with its page and writes a better one on the same idea, or drops it if it isn’t worth studying.' : q.origin.kind === 'mock-ai' ? 'It came from the on-device generator (not AI), so it’s simply removed.' : 'It waits in Review drafts for you to fix or discard.'}</p>
          <div className="stack">
            {REPORT_REASONS.map((r) => <button key={r} className="btn" onClick={() => sendReport(r)}>{r}</button>)}
          </div>
        </Modal>
      )}
      {source && (
        <Modal title={`Source: page ${source.index}`} onClose={() => setSource(null)}>
          <p className="source-excerpt">{q.sourceRefs[0]?.excerpt ? `“${q.sourceRefs[0].excerpt}”` : q.answerBasis === 'general' ? 'The question is on this page. The answer isn’t in your material: Claude answered it from general knowledge.' : q.answerBasis === 'key' ? 'The answer is from this page, your answer key.' : 'No excerpt saved.'}</p>
          <details><summary>Full page text</summary><p style={{ whiteSpace: 'pre-wrap' }}>{source.text}</p></details>
          <a href={href(`source/${source.sourceId}?page=${source.id}&hl=${encodeURIComponent(q.sourceRefs[0]?.excerpt ?? '')}`)}>Open in source viewer (pauses this session)</a>
        </Modal>
      )}
    </div>
  );
}
