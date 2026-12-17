import { AnswerNote } from '../../components/AnswerNote';
import { useState } from 'react';
import { useApp, useData } from '../../app/store';
import { href, navigate } from '../../app/router';
import { loadStudy, sourcesForUnit } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { nowIso, uid } from '../../adapters/storage/db';
import { UnitPictures } from '../training/UnitPictures';
import { HostLine } from '../../components/Host';
import { Back, Confirm } from '../../components/ui';
import { QuestionEditor, parseQuestionFile, type QuestionDraft } from './QuestionEditor';
import { parseCsv } from '../../domain/catalog/manifest';
import type { Concept, Question, Subject, Unit } from '../../domain/study/types';
import { isOnExam, testPassed, type ExamKind } from '../../domain/study/exams';
import { conceptMastery, MASTERY_LABEL } from '../../domain/study/scheduler';
import { mockProvider } from '../../adapters/ai/mock';
import { pagesOf } from '../../adapters/ingest';
import { addMoreQuestions, moreBase } from '../../adapters/moreQuestions';
import { claudeWriter, CLAUDE_WRITER_ID } from '../../adapters/ai/claude';
import { browserApi } from '../../adapters/sync/api';
import type { SourceRef } from '../../domain/study/types';

export function Library() {
  const { db, refresh, toast } = useApp();
  const data = useData(loadStudy);
  const [newSubject, setNewSubject] = useState('');
  const [unitFor, setUnitFor] = useState<string | null>(null);
  const [unitName, setUnitName] = useState('');
  const [unitDate, setUnitDate] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  if (!data) return null;

  const count = (u: Unit, st: Question['status']) => data.questions.filter((q) => q.unitId === u.id && q.status === st).length;

  return (
    <div>
      <h1>Library / Lab</h1>
      <HostLine humanId="HUMAN-OATS" screen="library" pose="pose1" />
      <div className="row gap" style={{ marginBottom: 12 }}>
        <a className="btn primary" href={href('import')}>⇪ Import material</a>
        <label className="row gap" style={{ fontWeight: 500 }}><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
      </div>
      <form className="panel row gap" onSubmit={async (e) => { e.preventDefault(); if (!newSubject.trim()) return; await repo.putSubject(db, newSubject); setNewSubject(''); refresh(); }}>
        <div style={{ flex: 1, minWidth: 200 }}><label htmlFor="ns">New subject</label><input id="ns" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} placeholder="e.g. Chemistry" /></div>
        <button className="btn" style={{ alignSelf: 'flex-end' }}>Add subject</button>
      </form>
      {data.subjects.length === 0 && <p className="panel">Nothing here yet. Import pages, or add a subject and type some questions.</p>}
      {data.subjects.filter((s) => showArchived || !s.archived).map((s) => (
        <section key={s.id} className="panel">
          <div className="row spread">
            <h2>{s.name} {s.demo && <span className="chip demo">DEMO sample</span>} {s.archived && <span className="chip">archived</span>}</h2>
            <div className="row gap">
              <button className="btn" onClick={() => { setUnitFor(s.id); setUnitName(''); setUnitDate(''); }}>Add unit</button>
              <button className="btn ghost" onClick={async () => { await db.put('subjects', { ...s, archived: !s.archived, updatedAt: nowIso() }); refresh(); }}>{s.archived ? 'Unarchive' : 'Archive'}</button>
            </div>
          </div>
          {unitFor === s.id && (
            <form className="row gap" onSubmit={async (e) => { e.preventDefault(); if (!unitName.trim()) return; await repo.putUnit(db, s.id, unitName, unitDate); setUnitFor(null); refresh(); toast('Unit added'); }}>
              <div style={{ flex: 2, minWidth: 180 }}><label htmlFor="un">Unit name</label><input id="un" value={unitName} onChange={(e) => setUnitName(e.target.value)} autoFocus /></div>
              <div style={{ flex: 1, minWidth: 150 }}><label htmlFor="ud">Test date (optional)</label><input id="ud" type="date" value={unitDate} onChange={(e) => setUnitDate(e.target.value)} /></div>
              <button className="btn primary" style={{ alignSelf: 'flex-end' }}>Create</button>
            </form>
          )}
          <ExamDates subject={s} units={data.units.filter((u) => u.subjectId === s.id && !u.archived)} />
          <ul className="plain">
            {data.units.filter((u) => u.subjectId === s.id && (showArchived || !u.archived)).map((u) => (
              <li key={u.id}>
                <a href={href(`library/unit/${u.id}`)}>{u.name}</a>{' '}
                <span className="muted small">{count(u, 'approved')} approved{count(u, 'draft') + count(u, 'flagged') ? ` · ${count(u, 'draft') + count(u, 'flagged')} to review` : ''}{u.examDate ? ` · test ${new Date(u.examDate + 'T12:00').toLocaleDateString()}` : ''}{u.archived ? ' · archived' : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Midterm and final dates for a subject, and which units each one covers. */
function ExamDates({ subject, units }: { subject: Subject; units: Unit[] }) {
  const { db, refresh } = useApp();
  const setDate = async (k: 'midtermDate' | 'finalDate', v: string) => { await db.put('subjects', { ...subject, [k]: v || undefined, updatedAt: nowIso() }); refresh(); };
  const toggle = async (u: Unit, exam: ExamKind, on: boolean) => { await db.put('units', { ...u, exams: { ...u.exams, [exam]: on }, updatedAt: nowIso() }); refresh(); };
  const count = (exam: ExamKind) => units.filter((u) => isOnExam(subject, u, exam)).length;
  return (
    <details className="exam-dates">
      <summary>
        Exams{subject.midtermDate || subject.finalDate ? ':' : ''}
        {subject.midtermDate && <span className="small"> midterm {new Date(subject.midtermDate + 'T12:00').toLocaleDateString()}</span>}
        {subject.finalDate && <span className="small"> · final {new Date(subject.finalDate + 'T12:00').toLocaleDateString()}</span>}
        {!subject.midtermDate && !subject.finalDate && <span className="muted small"> add a midterm or final date</span>}
      </summary>
      <div className="row gap" style={{ marginTop: 8 }}>
        <div><label htmlFor={`mt-${subject.id}`}>Midterm date</label><input id={`mt-${subject.id}`} type="date" value={subject.midtermDate ?? ''} onChange={(e) => setDate('midtermDate', e.target.value)} /></div>
        <div><label htmlFor={`fn-${subject.id}`}>Final date</label><input id={`fn-${subject.id}`} type="date" value={subject.finalDate ?? ''} onChange={(e) => setDate('finalDate', e.target.value)} /></div>
      </div>
      {units.length > 0 && (
        <table className="exam-table small">
          <thead><tr><th scope="col">Unit</th><th scope="col">On midterm</th><th scope="col">On final</th></tr></thead>
          <tbody>
            {units.map((u) => (
              <tr key={u.id}>
                <td>{u.name}{u.examDate ? <span className="muted"> · test {new Date(u.examDate + 'T12:00').toLocaleDateString()}{testPassed(u, new Date()) ? ' (done)' : ''}</span> : null}</td>
                <td><input type="checkbox" aria-label={`${u.name} on the midterm`} checked={isOnExam(subject, u, 'midterm')} onChange={(e) => toggle(u, 'midterm', e.target.checked)} /></td>
                <td><input type="checkbox" aria-label={`${u.name} on the final`} checked={isOnExam(subject, u, 'final')} onChange={(e) => toggle(u, 'final', e.target.checked)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">The final covers every unit unless you untick it. The midterm covers units tested on or before the midterm date, and units with no test date. A unit joins midterm and final study once its own test date has passed; before that, study it for its test.</p>
      <div className="row gap">
        <a className="btn small" href={href(`study?kind=exam&subject=${subject.id}&exam=midterm&activity=review`)} aria-disabled={!count('midterm')}>Study for the midterm ({count('midterm')} unit{count('midterm') === 1 ? '' : 's'})</a>
        <a className="btn small" href={href(`study?kind=exam&subject=${subject.id}&exam=final&activity=review`)} aria-disabled={!count('final')}>Study for the final ({count('final')} unit{count('final') === 1 ? '' : 's'})</a>
      </div>
    </details>
  );
}

export function UnitPage({ unitId }: { unitId: string }) {
  const { db, refresh, toast } = useApp();
  const data = useData(async (d) => ({ study: await loadStudy(d), sources: await sourcesForUnit(d, unitId) }), [unitId]);
  const [editing, setEditing] = useState<Question | 'new' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [importText, setImportText] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'approved' | 'draft' | 'flagged'>('all');
  const [tutorQ, setTutorQ] = useState('');
  const [tutorA, setTutorA] = useState<{ answer: string; refs: SourceRef[] } | null>(null);
  if (!data) return null;
  const unit = data.study.units.find((u) => u.id === unitId);
  if (!unit) return <div className="panel"><Back to="library" label="Library" /><p>This unit no longer exists.</p></div>;
  const concepts = data.study.concepts.filter((c) => c.unitId === unitId);
  const questions = data.study.questions.filter((q) => q.unitId === unitId && q.status !== 'archived');
  const shown = questions.filter((q) => filter === 'all' || q.status === filter);
  const review = questions.filter((q) => q.status === 'draft' || q.status === 'flagged').length;

  const saveQuestion = async (d: QuestionDraft & { newConcept?: string }, prev?: Question) => {
    let conceptIds = d.conceptIds;
    if (d.newConcept) {
      const c: Concept = { id: uid('con-'), unitId, title: d.newConcept, createdAt: nowIso() };
      await db.put('concepts', c);
      conceptIds = [c.id];
    }
    const { newConcept: _n, ...rest } = d;
    if (prev) await repo.reviseQuestion(db, prev, { ...rest, conceptIds });
    else {
      const ts = nowIso();
      await db.put('questions', { ...rest, conceptIds, id: uid('q-'), unitId, sourceRefs: [], status: 'approved', revision: 1, origin: { kind: 'manual' }, createdAt: ts, updatedAt: ts } satisfies Question);
    }
    refresh();
    toast(prev ? 'Saved as a new revision (history kept)' : 'Question added');
  };

  const parsed = importText !== null ? parseQuestionFile(importText, parseCsv) : null;

  return (
    <div>
      <Back to="library" label="Library" />
      <div className="row spread">
        <h1>{unit.name} {unit.demo && <span className="chip demo">DEMO sample</span>}</h1>
        <div className="row gap">
          <a className="btn primary" href={href(`study?kind=units&unit=${unitId}`)}>Study this unit</a>
          <a className="btn" href={href(`import?unit=${unitId}`)}>Add material</a>
        </div>
      </div>
      <div className="panel row gap">
        <div><label htmlFor="ed">Optional test date</label><input id="ed" type="date" value={unit.examDate ?? ''} onChange={async (e) => { await db.put('units', { ...unit, examDate: e.target.value || undefined, updatedAt: nowIso() }); refresh(); }} /></div>
        <p className="muted small" style={{ flex: 1 }}>A test date only helps order suggestions. It never adds countdowns or penalties.</p>
        <button className="btn ghost" onClick={async () => { await db.put('units', { ...unit, archived: !unit.archived, updatedAt: nowIso() }); refresh(); }}>{unit.archived ? 'Unarchive' : 'Archive unit'}</button>
        <button className="btn danger" onClick={() => setConfirmDelete(true)}>Delete unit…</button>
      </div>

      <section className="panel">
        <h2>Sources</h2>
        {data.sources.length === 0 ? <p className="muted">No sources yet. <a href={href(`import?unit=${unitId}`)}>Import pages</a>.</p> : (
          <ul className="plain">{data.sources.map((s) => <li key={s.id}><a href={href(`source/${s.id}`)}>{s.title}</a> <span className="muted small">{s.kind}{s.demo ? ' · demo text' : ''}</span></li>)}</ul>
        )}
        {review > 0 && <p className="notice info">{review} generated question(s) need review. <a href={href(`review/${unitId}`)}>Review drafts</a></p>}
      </section>

      <UnitPictures unitId={unitId} questions={questions} />

      <section className="panel">
        <h2>Concepts</h2>
        {concepts.length === 0 ? <p className="muted">No concepts yet.</p> : (
          <ul className="plain">{concepts.map((c) => {
            const qs = questions.filter((q) => q.conceptIds.includes(c.id) && q.status === 'approved');
            return <li key={c.id}>{c.title} <span className="muted small">· {MASTERY_LABEL[conceptMastery(qs.map((q) => data.study.states.get(q.id)))]} · {qs.length} question(s)</span></li>;
          })}</ul>
        )}
      </section>

      <section className="panel">
        <div className="row spread">
          <h2>Questions</h2>
          <div className="row gap">
            <MoreQuestions unitId={unitId} questions={questions} />
            <button className="btn" onClick={() => setEditing('new')}>+ Add question</button>
            <button className="btn" onClick={() => setImportText('')}>Import CSV / JSON</button>
          </div>
        </div>
        <div className="choice-list" role="radiogroup" aria-label="Filter questions">
          {(['all', 'approved', 'draft', 'flagged'] as const).map((f) => <label key={f}><input type="radio" name="qf" checked={filter === f} onChange={() => setFilter(f)} /><span>{f}</span></label>)}
        </div>
        <table className="data" style={{ marginTop: 10 }}>
          <thead><tr><th>Question</th><th>Type</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((q) => (
              <tr key={q.id}>
                <td>{q.prompt}<div className="muted small">Answer: {q.answerLabel ?? q.answer} <AnswerNote q={q} /></div>{q.sourceRefs[0] && <a className="small" href={href(`source/${q.sourceRefs[0].sourceId}?page=${q.sourceRefs[0].pageId}&hl=${encodeURIComponent(q.sourceRefs[0].excerpt ?? '')}`)}>Show source</a>}</td>
                <td>{q.mode}</td>
                <td><span className={`chip ${q.status === 'approved' ? 'ok' : q.status === 'flagged' ? 'warn' : 'draft'}`}>{q.status}</span>{q.origin.kind === 'mock-ai' && <span className="chip mock">mock</span>}{q.revision > 1 && <span className="muted small"> r{q.revision}</span>}</td>
                <td className="row gap">
                  <button className="btn" onClick={() => setEditing(q)}>Edit</button>
                  {q.status !== 'approved' && <button className="btn" onClick={async () => { await db.put('questions', { ...q, status: 'approved', updatedAt: nowIso() }); refresh(); }}>Approve</button>}
                  {q.status === 'approved' && <button className="btn ghost" onClick={async () => { await db.put('questions', { ...q, status: 'flagged', updatedAt: nowIso() }); refresh(); }}>Flag</button>}
                  <button className="btn ghost" onClick={async () => { await db.put('questions', { ...q, status: 'archived', updatedAt: nowIso() }); refresh(); toast('Archived (attempt history kept)'); }}>Archive</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="muted">No questions in this view.</p>}
      </section>

      {data.sources.length > 0 && (
        <section className="panel">
          <h2>Ask about this unit <span className="chip mock">Mock tutor — keyword match, not AI</span></h2>
          <form className="row gap" onSubmit={async (e) => {
            e.preventDefault();
            const pages = (await Promise.all(data.sources.map((s) => pagesOf(db, s.id)))).flat().map((p) => ({ pageId: p.id, sourceId: p.sourceId, text: p.text }));
            setTutorA(await mockProvider.tutor({ question: tutorQ, pages }));
          }}>
            <input aria-label="Your question" value={tutorQ} onChange={(e) => setTutorQ(e.target.value)} placeholder="e.g. What do ribosomes do?" style={{ flex: 1, minWidth: 200 }} />
            <button className="btn">Ask</button>
          </form>
          {tutorA && <div className="answer-box neutral"><p>{tutorA.answer}</p>{tutorA.refs[0] && <a href={href(`source/${tutorA.refs[0].sourceId}?page=${tutorA.refs[0].pageId}&hl=${encodeURIComponent(tutorA.refs[0].excerpt ?? '')}`)}>Show source</a>}</div>}
        </section>
      )}

      {editing && <QuestionEditor title={editing === 'new' ? 'Add question' : 'Edit question'} initial={editing === 'new' ? undefined : editing} concepts={concepts} onClose={() => setEditing(null)} onSave={(d) => saveQuestion(d, editing === 'new' ? undefined : editing)} />}

      {importText !== null && (
        <Confirm title="Import questions (CSV or JSON)" confirmLabel={`Import ${parsed?.rows.length ?? 0} valid question(s)`} onClose={() => setImportText(null)} onConfirm={async () => {
          if (!parsed?.rows.length) throw new Error('Nothing valid to import.');
          const ts = nowIso();
          const tx = db.transaction('questions', 'readwrite');
          for (const r of parsed.rows) await tx.store.put({ ...r, id: uid('q-'), unitId, sourceRefs: [], status: 'approved', revision: 1, origin: { kind: 'import' }, createdAt: ts, updatedAt: ts } satisfies Question);
          await tx.done;
          refresh(); toast(`Imported ${parsed.rows.length} question(s)`);
        }}>
          <p className="small">CSV header: <code>mode,prompt,answer,accepted,choices,rationale</code>. Separate multiple accepted answers or choices with <code>|</code>. Modes: flashcard, mcq, tf, short, cloze. Or paste a JSON array with the same fields.</p>
          <input type="file" accept=".csv,.json,text/csv,application/json" aria-label="Choose a CSV or JSON file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImportText(await f.text()); }} />
          <textarea aria-label="Or paste CSV / JSON" value={importText} onChange={(e) => setImportText(e.target.value)} rows={6} />
          {parsed && importText.trim() && <p>{parsed.rows.length} valid, {parsed.errors.length} problem(s).</p>}
          {parsed && parsed.errors.length > 0 && <ul className="notice danger small">{parsed.errors.slice(0, 10).map((x, i) => <li key={i}>{x}</li>)}</ul>}
        </Confirm>
      )}

      {confirmDelete && (
        <Confirm title={`Delete “${unit.name}”?`} danger confirmLabel="Delete unit and its material" onClose={() => setConfirmDelete(false)} onConfirm={async () => {
          const r = await repo.deleteUnitCascade(db, unitId);
          toast(`Deleted ${r.questions} question(s) and ${r.sources} source(s).`);
          refresh(); navigate('library');
        }}>
          <p>This permanently deletes this unit's {questions.length} question(s), concepts, review schedule, and {data.sources.length} source(s) including the original photos and PDFs.</p>
          <p><strong>Kept:</strong> your earned points, cards, packs and the history of past attempts. Other units are untouched.</p>
          <p className="muted small">Tip: “Archive” hides a unit without deleting anything. Export a backup first if unsure.</p>
        </Confirm>
      )}
    </div>
  );
}

/**
 * Claude writes other ways to ask what this unit already covers: the other way
 * round ("Who was the first president?" for "Who was George Washington?"), as
 * another type, one fact at a time. The new questions go straight into play.
 */
function MoreQuestions({ unitId, questions }: { unitId: string; questions: Question[] }) {
  const { db, settings, updateSettings, account, refresh, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [askConsent, setAskConsent] = useState(false);
  if (!account) return null;
  const written = questions.filter((q) => q.status === 'approved' && !q.figure && q.mode !== 'locate' && q.mode !== 'order');
  if (!written.length) return null;
  const run = async () => {
    setBusy(true);
    try {
      // Questions without extras first; once they all have some, ask for even more.
      const again = moreBase(questions, unitId, false).length === 0;
      const r = await addMoreQuestions(db, claudeWriter(browserApi()), unitId, { again });
      toast(r.added ? `Claude added ${r.added} new question${r.added === 1 ? '' : 's'}.` : 'Claude had no new questions this time.');
    } catch (e) {
      toast(`Couldn't make more questions: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return (
    <>
      <button className="btn" disabled={busy} title="Claude writes new questions that ask the same things in other ways"
        onClick={() => (settings.aiConsent[CLAUDE_WRITER_ID] ? void run() : setAskConsent(true))}>
        {busy ? 'Claude is writing… (about a minute)' : '✨ Make more questions'}
      </button>
      {askConsent && (
        <Confirm title="Make more questions with Claude?" confirmLabel="Agree and make questions" onClose={() => setAskConsent(false)} onConfirm={async () => {
          await updateSettings({ aiConsent: { ...settings.aiConsent, [CLAUDE_WRITER_ID]: new Date().toISOString() } });
          setAskConsent(false);
          void run();
        }}>
          <p>PokerMans sends <strong>this unit's questions and answers</strong> to Anthropic, the company that makes Claude, which writes new questions that ask the same things in other ways. Your name and the rest of your game are not sent.</p>
          <p className="small">Under its terms for this kind of use, Anthropic doesn't train its AI on what's sent. Claude can make mistakes; you can report any question while you study.</p>
        </Confirm>
      )}
    </>
  );
}
