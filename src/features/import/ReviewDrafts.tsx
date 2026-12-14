import { useState } from 'react';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import { loadStudy } from '../../adapters/storage/queries';
import { approveDrafts } from '../../adapters/ingest';
import { mockProvider } from '../../adapters/ai/mock';
import { nowIso, uid } from '../../adapters/storage/db';
import * as repo from '../../adapters/storage/repo';
import { Back } from '../../components/ui';
import { AnswerNote } from '../../components/AnswerNote';
import { QuestionEditor } from '../library/QuestionEditor';
import type { Question } from '../../domain/study/types';

const HIGH = 0.7;

export function ReviewDrafts({ unitId }: { unitId: string }) {
  const { db, refresh, toast } = useApp();
  const data = useData(loadStudy);
  const [editing, setEditing] = useState<Question | null>(null);
  if (!data) return null;
  const unit = data.units.find((u) => u.id === unitId);
  const drafts = data.questions.filter((q) => q.unitId === unitId && (q.status === 'draft' || q.status === 'flagged'));
  const high = drafts.filter((q) => q.status === 'draft' && (q.origin.confidence ?? 0) >= HIGH);
  const concepts = data.concepts.filter((c) => c.unitId === unitId);
  const setStatus = async (q: Question, status: Question['status']) => { await db.put('questions', { ...q, status, updatedAt: nowIso() }); refresh(); };

  return (
    <div>
      <Back to={`library/unit/${unitId}`} label={unit?.name ?? 'Unit'} />
      <h1>Review drafts</h1>
      <p className="notice">Drafts are not used for graded practice until you approve them. Generated questions can be wrong: check the answer against the source. {drafts.some((q) => q.origin.kind === 'mock-ai') && <><span className="chip mock">mock</span> drafts come from the local pattern-matcher, not AI.</>}</p>
      {drafts.length === 0 ? <p className="panel">Nothing to review. <a href={href(`library/unit/${unitId}`)}>Back to the unit</a></p> : (
        <>
          <div className="row gap" style={{ marginBottom: 12 }}>
            {drafts.some((q) => q.origin.kind === 'mock-ai') && <button className="btn danger" onClick={async () => { const ids = drafts.filter((q) => q.origin.kind === 'mock-ai'); const tx = db.transaction('questions', 'readwrite'); for (const q of ids) await tx.store.put({ ...q, status: 'archived', updatedAt: nowIso() }); await tx.done; refresh(); toast(`Discarded ${ids.length} on-device draft(s)`); }}>Discard all {drafts.filter((q) => q.origin.kind === 'mock-ai').length} on-device drafts</button>}
            <button className="btn" disabled={!high.length} onClick={async () => { await approveDrafts(db, high.map((q) => q.id)); refresh(); toast(`Approved ${high.length} high-confidence draft(s)`); }}>Approve {high.length} high-confidence draft(s)</button>
            <span className="muted small">Optional shortcut. You decide.</span>
          </div>
          <ul className="plain" style={{ listStyle: 'none', padding: 0 }}>
            {drafts.map((q) => (
              <li key={q.id} className="panel panel-tight">
                <div className="row spread">
                  <span><span className={`chip ${q.status === 'flagged' ? 'warn' : 'draft'}`}>{q.status}</span> <span className="chip">{q.mode}</span> <span className={`chip ${q.origin.kind === 'ai' ? 'ok' : 'mock'}`}>{q.origin.kind === 'ai' ? 'Claude' : q.origin.kind === 'mock-ai' ? 'on-device, not AI' : q.origin.kind}</span> {q.status === 'flagged' && q.hint?.startsWith('Flagged automatically') ? null : q.status === 'flagged' ? <span className="muted small">reported by you</span> : null}</span>
                  {q.sourceRefs[0] && <a className="small" href={href(`source/${q.sourceRefs[0].sourceId}?page=${q.sourceRefs[0].pageId}&hl=${encodeURIComponent(q.sourceRefs[0].excerpt ?? '')}`)}>Show source</a>}
                </div>
                <p><strong>{q.prompt}</strong></p>
                <p className="small">Answer: {q.answerLabel ?? q.answer} <AnswerNote q={q} /></p>
                {q.hint?.startsWith('Flagged automatically') && <p className="notice small">{q.hint}</p>}
                {q.sourceRefs[0]?.excerpt && <p className="source-excerpt">“{q.sourceRefs[0].excerpt}”</p>}
                <div className="row gap">
                  <button className="btn primary" onClick={() => approveDrafts(db, [q.id]).then(refresh)}>Approve</button>
                  <button className="btn" onClick={() => setEditing(q)}>Edit</button>
                  {q.status !== 'flagged' && <button className="btn" onClick={() => setStatus(q, 'flagged')}>Flag</button>}
                  <button className="btn" onClick={async () => {
                    const alt = await mockProvider.alternativeWording({ prompt: q.prompt, answer: q.answer, mode: q.mode, sourceText: q.sourceRefs[0]?.excerpt ?? '' });
                    if (!alt) { toast('The mock generator has no alternative for this type.'); return; }
                    const ts = nowIso();
                    await db.put('questions', { ...q, id: uid('draft-'), prompt: alt.prompt, mode: alt.mode, status: 'draft', revision: 1, createdAt: ts, updatedAt: ts, supersedes: undefined } satisfies Question);
                    refresh(); toast('Alternative wording added as a new draft (same concept)');
                  }}>Alternative wording</button>
                  <button className="btn danger" onClick={() => setStatus(q, 'archived')}>Discard</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {editing && <QuestionEditor title="Edit draft" initial={editing} concepts={concepts} onClose={() => setEditing(null)} onSave={async (d) => { await repo.reviseQuestion(db, editing, d); refresh(); }} />}
    </div>
  );
}
