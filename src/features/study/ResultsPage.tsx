import { AnswerNote } from '../../components/AnswerNote';
import { useApp, useData, cryptoRand } from '../../app/store';
import { sessionAttempts, loadStudy } from '../../adapters/storage/queries';
import { continuePlan, displayPrompt } from '../../domain/study/session';
import { href, navigate } from '../../app/router';
import * as repo from '../../adapters/storage/repo';
import type { Question, StudySession } from '../../domain/study/types';
import type { LedgerEntry } from '../../domain/economy/rewards';
import { chickapuLine, ChickapuSays } from '../../components/Host';
import { rewardsConfig } from '../../domain/economy/rewards';

export function ResultsPage({ sessionId }: { sessionId: string }) {
  const { db, settings, currency } = useApp();
  const data = useData(async (d) => {
    const session = (await d.get('sessions', sessionId)) as StudySession | undefined;
    const attempts = await sessionAttempts(d, sessionId);
    const qs = new Map<string, Question>();
    for (const a of attempts) if (!qs.has(a.questionId)) { const q = (await d.get('questions', a.questionId)) as Question | undefined; if (q) qs.set(q.id, q); }
    const ledger = ((await d.getAll('ledger')) as LedgerEntry[]).filter((e) => e.sessionId === sessionId);
    const more = session ? continuePlan(session, { ...(await loadStudy(d)), now: new Date() }, Math.random).questionIds.length : 0;
    return { session, attempts, qs, ledger, more };
  }, [sessionId]);
  if (!data) return null;
  if (!data.session) return <p className="panel">Session not found.</p>;
  const { attempts, qs, ledger } = data;
  const count = (f: (r: string) => boolean) => attempts.filter((a) => f(a.result)).length;
  const correct = count((r) => r === 'correct' || r === 'self_known');
  const wrong = count((r) => r === 'incorrect' || r === 'self_missed' || r === 'dont_know');
  const unsure = count((r) => r === 'self_unsure');
  const skipped = count((r) => r === 'skipped');
  const missedIds = [...new Set(attempts.filter((a) => ['incorrect', 'self_missed', 'dont_know', 'self_unsure'].includes(a.result)).map((a) => a.questionId))];
  const earned = ledger.reduce((s, e) => s + e.delta, 0);
  const byLabel = new Map<string, { n: number; total: number }>();
  for (const e of ledger) { const x = byLabel.get(e.label) ?? { n: 0, total: 0 }; byLabel.set(e.label, { n: x.n + 1, total: x.total + e.delta }); }
  const distinct = new Set(attempts.filter((a) => a.result !== 'skipped').map((a) => a.questionId)).size;
  const bonus = ledger.some((e) => e.reason === 'session_complete');

  async function reviewMissed() {
    // Retry the same way: flashcards as flashcards, a quiz as a quiz, and so on.
    const was = data!.session!.activity;
    const s = await repo.createSession(db, { activity: was === 'choice' ? 'quiz' : was, selection: { kind: 'custom', questionIds: missedIds }, length: missedIds.length, feedback: 'immediate', questionIds: missedIds });
    navigate(`session/${s.id}`);
  }

  async function keepGoing() {
    const plan = continuePlan(data!.session!, { ...(await loadStudy(db)), now: new Date() }, cryptoRand());
    if (!plan.questionIds.length) return;
    const s = await repo.createSession(db, { ...plan, feedback: data!.session!.feedback });
    navigate(`session/${s.id}`);
  }
  const sel = data.session.selection;
  const keepLabel = data.session.firstRound ? 'See more flash cards for this test'
    : sel.kind === 'units' || sel.kind === 'subject' || sel.kind === 'exam' ? 'Continue practicing this test' : 'Continue practicing';

  return (
    <div className="study-card">
      <h1>Results</h1>
      {data.more > 0 && (
        <div className="row gap">
          <button className="btn primary big" onClick={keepGoing}>{keepLabel}</button>
        </div>
      )}
      {!settings.plainStudy && settings.hostChatter && <ChickapuSays mood="happy" line={chickapuLine('session_end', attempts.length)} />}
      <div className="panel grid-3">
        <div><div className="stat">{attempts.length}</div><div className="stat-label">attempts</div></div>
        <div><div className="stat">{correct}</div><div className="stat-label">correct / known</div></div>
        <div><div className="stat">{wrong}</div><div className="stat-label">to look at again</div></div>
        <div><div className="stat">{unsure}</div><div className="stat-label">unsure</div></div>
        <div><div className="stat">{skipped}</div><div className="stat-label">skipped (no penalty)</div></div>
      </div>
      {!settings.hideRewards && (
        <section className="panel">
          <h2>{currency.label} earned: {earned}</h2>
          {ledger.length === 0 ? <p className="muted">No new points this time (repeats of items that aren't due yet don't earn points, but practice still counts for you).</p> : (
            <table className="data"><tbody>{[...byLabel].map(([l, v]) => <tr key={l}><td>{l}</td><td>×{v.n}</td><td>+{v.total} {currency.short}</td></tr>)}</tbody></table>
          )}
          {!bonus && <p className="muted small">Session bonus (+{rewardsConfig.events.sessionComplete}) needs {rewardsConfig.session.minDistinctAttempts} different questions answered and the set finished. This one: {distinct} answered.</p>}
        </section>
      )}
      {missedIds.length > 0 && (
        <section className="panel">
          <h2>Worth another look</h2>
          <ul className="plain">
            {missedIds.map((id) => { const q = qs.get(id); return q ? <li key={id}><strong>{displayPrompt(q)}</strong><br />Answer: {q.answerLabel ?? q.answer} <AnswerNote q={q} />{q.rationale ? <span className="muted small"> — {q.rationale}</span> : null}{q.sourceRefs[0] && <> · <a className="small" href={href(`source/${q.sourceRefs[0].sourceId}?page=${q.sourceRefs[0].pageId}&hl=${encodeURIComponent(q.sourceRefs[0].excerpt ?? '')}`)}>source</a></>}</li> : null; })}
          </ul>
          <button className="btn" onClick={reviewMissed}>Review these now (optional)</button>
        </section>
      )}
      <div className="row gap">
        <a className={`btn ${data.more > 0 ? '' : 'primary'}`} href={href('')}>Back to Headquarters</a>
        <a className="btn" href={href('study')}>Study something else</a>
        {!settings.hideRewards && <a className="btn" href={href('shop')}>Shop</a>}
      </div>
    </div>
  );
}
