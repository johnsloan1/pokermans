import { HostLine } from '../../components/Host';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import { loadStudy, sourcesForUnit } from '../../adapters/storage/queries';
import { pagesOf } from '../../adapters/ingest';
import { conceptMastery, isDue, MASTERY_LABEL, masteryOf } from '../../domain/study/scheduler';
import type { Attempt } from '../../domain/study/types';
import type { LedgerEntry } from '../../domain/economy/rewards';

export function ProgressPage() {
  const { settings, currency } = useApp();
  const data = useData(async (db) => {
    const study = await loadStudy(db);
    const attempts = (await db.getAll('attempts')) as Attempt[];
    const ledger = ((await db.getAll('ledger')) as LedgerEntry[]).sort((a, b) => b.ts.localeCompare(a.ts));
    const coverage = new Map<string, { pages: number; cited: number }>();
    for (const u of study.units) {
      const pages = (await Promise.all((await sourcesForUnit(db, u.id)).map((s) => pagesOf(db, s.id)))).flat();
      const cited = new Set(study.questions.filter((q) => q.unitId === u.id && q.status === 'approved').flatMap((q) => q.sourceRefs.map((r) => r.pageId)));
      coverage.set(u.id, { pages: pages.length, cited: pages.filter((p) => cited.has(p.id)).length });
    }
    return { study, attempts, ledger, coverage };
  });
  if (!data) return null;
  const { study, attempts, ledger, coverage } = data;
  const now = new Date();
  const corrections = attempts.filter((a) => a.overriddenFrom);

  return (
    <div>
      <h1>Progress</h1>
      <HostLine humanId="HUMAN-PICKLES" screen="tutor" pose="pose1" />
      <p className="muted">Based only on what you've actually answered. “Retained” needs several successful reviews spread over time, including at least one graded answer.</p>
      {study.units.filter((u) => !u.archived).map((u) => {
        const qs = study.questions.filter((q) => q.unitId === u.id && q.status === 'approved');
        if (!qs.length) return null;
        const concepts = study.concepts.filter((c) => c.unitId === u.id);
        const counts = { not_started: 0, learning: 0, practicing: 0, retained: 0 };
        for (const q of qs) counts[masteryOf(study.states.get(q.id))]++;
        const due = qs.filter((q) => isDue(study.states.get(q.id), now)).length;
        const cov = coverage.get(u.id);
        return (
          <section key={u.id} className="panel">
            <div className="row spread"><h2>{u.name}</h2><a className="btn" href={href(`study?kind=units&unit=${u.id}`)}>Study</a></div>
            <p className="small">{qs.length} questions: {Object.entries(counts).map(([k, v]) => `${v} ${MASTERY_LABEL[k as keyof typeof counts].toLowerCase()}`).join(' · ')}{due ? ` · ${due} ready for review (optional)` : ''}</p>
            {cov && cov.pages > 0 && <p className="small muted">Source coverage: {cov.cited} of {cov.pages} page(s) have approved questions linked to them.</p>}
            {u.examDate && <p className="small muted">Test date: {new Date(u.examDate + 'T12:00').toLocaleDateString()}. Use it to choose what to review; there's no countdown.</p>}
            {concepts.length > 0 && (
              <table className="data">
                <thead><tr><th>Concept</th><th>Status</th><th>Evidence</th><th>Last review</th></tr></thead>
                <tbody>{concepts.map((c) => {
                  const states = qs.filter((q) => q.conceptIds.includes(c.id)).map((q) => study.states.get(q.id));
                  const ev = states.reduce((s, x) => ({ g: s.g + (x?.evidence.gradedCorrect ?? 0), w: s.w + (x?.evidence.gradedIncorrect ?? 0), self: s.self + (x?.evidence.selfKnown ?? 0) + (x?.evidence.selfUnsure ?? 0) + (x?.evidence.selfMissed ?? 0) }), { g: 0, w: 0, self: 0 });
                  const last = states.map((x) => x?.lastReview).filter(Boolean).sort().pop();
                  return <tr key={c.id}><td>{c.title}</td><td>{MASTERY_LABEL[conceptMastery(states)]}</td><td className="small">{ev.g} right · {ev.w} not yet · {ev.self} self-rated</td><td className="small">{last ? new Date(last).toLocaleDateString() : '—'}</td></tr>;
                })}</tbody>
              </table>
            )}
          </section>
        );
      })}
      <section className="panel">
        <h2>Grade corrections</h2>
        {corrections.length === 0 ? <p className="muted">None. If the app marks a right answer wrong, use “I was right” on the feedback screen.</p> : <ul className="plain">{corrections.map((a) => <li key={a.id}>{a.promptSnapshot} <span className="muted small">— you answered “{a.response}” on {new Date(a.ts).toLocaleDateString()}, changed from {a.overriddenFrom} to correct</span></li>)}</ul>}
      </section>
      {!settings.hideRewards && (
        <section className="panel">
          <h2>{currency.label} history</h2>
          <p className="small muted">Every change to your balance, newest first. Points are never taken away for mistakes.</p>
          <table className="data"><tbody>{ledger.slice(0, 100).map((e) => <tr key={e.id}><td className="small">{new Date(e.ts).toLocaleString()}</td><td>{e.label}</td><td style={{ textAlign: 'right', color: e.delta < 0 ? 'var(--bad)' : 'var(--ok)' }}>{e.delta > 0 ? '+' : ''}{e.delta}</td></tr>)}</tbody></table>
        </section>
      )}
    </div>
  );
}
