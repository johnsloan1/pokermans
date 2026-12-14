import { useState } from 'react';
import { useApp, useData, cryptoRand } from '../../app/store';
import { navigate, href } from '../../app/router';
import { loadStudy } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { selectPool, orderSession, usesTypedShort, flashcardRepeats } from '../../domain/study/session';
import { examStudyUnits, formatDay, pastTests, upcoming, type ExamKind, type UpcomingItem } from '../../domain/study/exams';
import type { Activity, SessionSelection } from '../../domain/study/types';
import { HostLine } from '../../components/Host';
import { AssetImage } from '../../components/art';

const LENGTHS = [5, 10, 20] as const;

export function StudySetup({ query }: { query: URLSearchParams }) {
  const { db, settings, catalog } = useApp();
  const data = useData(loadStudy);
  const [kind, setKind] = useState<SessionSelection['kind']>((query.get('kind') as SessionSelection['kind']) || 'all');
  const [unitIds, setUnitIds] = useState<string[]>(query.get('unit') ? query.get('unit')!.split(',').filter(Boolean) : []);
  const [subjectId, setSubjectId] = useState(query.get('subject') ?? '');
  const [exam, setExam] = useState<ExamKind>(query.get('exam') === 'midterm' ? 'midterm' : 'final');
  const [includeUpcoming, setIncludeUpcoming] = useState(false);
  const [includeShort, setIncludeShort] = useState(false);
  const askedActivity = query.get('activity') as Activity | null;
  const [activity, setActivityRaw] = useState<Activity>(askedActivity === 'choice' ? 'quiz' : askedActivity || 'flashcards');
  // Flashcards default to every card (a baseline of what you know and miss); the others to 10 or 20.
  const defaultLength = (a: Activity) => (a === 'flashcards' ? 'all' : a === 'test' ? '20' : '10');
  const [length, setLength] = useState<string>(defaultLength(activity));
  const [lengthTouched, setLengthTouched] = useState(false);
  const setActivity = (a: Activity) => { setActivityRaw(a); if (!lengthTouched) setLength(defaultLength(a)); };
  const pickLength = (l: string) => { setLength(l); setLengthTouched(true); };
  const [custom, setCustom] = useState(15);
  const [feedback, setFeedback] = useState(settings.feedbackDefault);
  if (!data) return null;

  const sel: SessionSelection = kind === 'exam' ? { kind, subjectId, exam, includeUpcoming, includeShort } : { kind, unitIds, subjectId, includeShort };
  const now = new Date();
  const pool = selectPool(sel, activity, { questions: data.questions, units: data.units, subjects: data.subjects, states: data.states, now });
  const shortCount = usesTypedShort(activity) ? selectPool({ ...sel, includeShort: true }, activity, { questions: data.questions, units: data.units, subjects: data.subjects, states: data.states, now }).filter((q) => q.mode === 'short').length : 0;
  const soon = upcoming(data.subjects, data.units, now).slice(0, 5);
  const past = pastTests(data.subjects, data.units, now);
  const prepFor = (it: UpcomingItem) => {
    if (it.kind === 'test') { setKind('units'); setUnitIds([it.unitId!]); }
    else { setKind('exam'); setSubjectId(it.subjectId); setExam(it.kind); }
    setActivity('review');
  };
  const examSubject = data.subjects.find((s) => s.id === subjectId);
  const examSplit = kind === 'exam' && examSubject ? examStudyUnits(examSubject, data.units, exam, now) : { included: [], notYet: [] };
  const n = length === 'open' ? null : length === 'all' ? pool.length : length === 'custom' ? custom : Number(length);

  async function start() {
    const ordered = orderSession(pool, sel, activity, data!.units, data!.states, now, cryptoRand());
    const ids = (n === null ? ordered : ordered.slice(0, n)).map((q) => q.id);
    const repeat = activity === 'flashcards' ? flashcardRepeats(pool, data!.states) : [];
    const s = await repo.createSession(db, { activity, selection: sel, length: n, feedback: activity === 'flashcards' ? 'immediate' : feedback, questionIds: ids, repeat });
    navigate(`session/${s.id}`);
  }

  const activeUnits = data.units.filter((u) => !u.archived);
  return (
    <div>
      <h1>Study</h1>
      <HostLine humanId="HUMAN-MUSTARD" screen="quiz" pose="pose2" />
      {(soon.length > 0 || past.length > 0) && (
        <section className="panel" aria-labelledby="soon-h">
          <h2 id="soon-h">Coming up</h2>
          <ul className="plain upcoming">
            {soon.map((it) => (
              <li key={`${it.kind}-${it.subjectId}-${it.unitId ?? ''}`} className="row spread gap">
                <span><strong>{it.label}</strong> <span className="muted small">· {formatDay(it.date, now)}</span></span>
                <button className="btn small" onClick={() => prepFor(it)}>Study for it</button>
              </li>
            ))}
          </ul>
          {soon.length === 0 && <p className="muted">Nothing coming up.</p>}
          {past.length > 0 && (
            <details className="past-tests">
              <summary>Past unit tests ({past.length})</summary>
              <p className="muted small">Once a unit's test date passes, the unit counts toward its subject's midterm and final. If a test was moved, change its date and it comes back to "Coming up".</p>
              <ul className="plain upcoming">
                {past.map((it) => (
                  <li key={it.unitId} className="row spread gap">
                    <span>{it.label} <span className="muted small">· was {formatDay(it.date, now)}</span></span>
                    <span className="row gap-sm">
                      <button className="btn small" onClick={() => prepFor(it)}>Study for it</button>
                      <a className="btn small ghost" href={href(`library/unit/${it.unitId}`)}>Change date</a>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="muted small">Add test dates on a unit, and midterm and final dates on a subject, in the <a href={href('library')}>Library</a>.</p>
        </section>
      )}
      <div className="panel stack">
        <fieldset>
          <legend>What to study</legend>
          <div className="choice-list">
            {([['all', 'Everything (all subjects, mixed)'], ['subject', 'A subject'], ['exam', 'Midterm or final'], ['units', 'Chosen units'], ['due', 'Ready for review'], ['missed', 'Missed items'], ['new', 'Not seen yet']] as const).map(([k, l]) => (
              <label key={k}><input type="radio" name="scope" checked={kind === k} onChange={() => setKind(k)} /><span>{l}</span></label>
            ))}
          </div>
          {kind === 'all' && <p className="muted small" style={{ marginTop: 8 }}>Every subject in one round, shuffled so subjects take turns.</p>}
          {kind === 'exam' && (
            <div className="stack" style={{ marginTop: 8 }}>
              <div className="row gap">
                <select aria-label="Subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                  <option value="">Choose a subject…</option>{data.subjects.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <label className="row gap-sm"><input type="radio" name="exam" checked={exam === 'midterm'} onChange={() => setExam('midterm')} /> Midterm{examSubject?.midtermDate ? ` (${formatDay(examSubject.midtermDate, now)})` : ''}</label>
                <label className="row gap-sm"><input type="radio" name="exam" checked={exam === 'final'} onChange={() => setExam('final')} /> Final{examSubject?.finalDate ? ` (${formatDay(examSubject.finalDate, now)})` : ''}</label>
              </div>
              {examSubject && (
                <div className="small">
                  <p className="muted" style={{ margin: 0 }}>Covers {examSplit.included.length ? examSplit.included.map((u) => u.name).join(', ') : 'no tested units yet'}. Change which units count in the <a href={href('library')}>Library</a>.</p>
                  {examSplit.notYet.length > 0 && (
                    <>
                      <p className="muted" style={{ margin: '4px 0 0' }}>Not tested yet, so not included: {examSplit.notYet.map((u) => `${u.name} (test ${formatDay(u.examDate!, now)})`).join(', ')}. They join after their test date.</p>
                      <label className="row gap-sm"><input type="checkbox" checked={includeUpcoming} onChange={(e) => setIncludeUpcoming(e.target.checked)} /> Include them anyway</label>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {kind === 'subject' && (
            <select aria-label="Subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} style={{ marginTop: 8 }}>
              <option value="">Choose…</option>{data.subjects.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {kind === 'units' && (
            <div className="choice-list" style={{ marginTop: 8 }}>
              {activeUnits.map((u) => (
                <label key={u.id}><input type="checkbox" checked={unitIds.includes(u.id)} onChange={(e) => setUnitIds(e.target.checked ? [...unitIds, u.id] : unitIds.filter((x) => x !== u.id))} /><span>{data.subjects.find((s) => s.id === u.subjectId)?.name} · {u.name}</span></label>
              ))}
            </div>
          )}
        </fieldset>
        <fieldset>
          <legend>Activity</legend>
          <div className="choice-list">
            <label><input type="radio" name="act" checked={activity === 'flashcards'} onChange={() => setActivity('flashcards')} /><span>Flashcards</span></label>
            <label><input type="radio" name="act" checked={activity === 'quiz'} onChange={() => setActivity('quiz')} /><span><AssetImage catalog={catalog} assetId="UI-ICON-NAV-QUIZ" alt="" className="choice-ico" eager fallback={null} />Quiz</span></label>
            <label><input type="radio" name="act" checked={activity === 'test'} onChange={() => setActivity('test')} /><span>Practice Test</span></label>
            <label><input type="radio" name="act" checked={activity === 'review'} onChange={() => setActivity('review')} /><span>Adaptive review</span></label>
          </div>
          <p className="muted small">{activity === 'flashcards'
            ? 'Read the front, tap the card to flip it, then say how you did. Cards you missed come first and come back again at the end. Points: 1 per card for your first 20 cards a day, then they get smaller (1 per 2 cards, then 1 per 5).'
            : activity === 'quiz' ? 'Multiple choice: pick the right answer from four. Fill-ins and short cards become multiple choice too, with wrong choices taken from your own material. Maps, diagrams and timelines are answered by tapping.'
            : activity === 'test' ? 'The extra challenge: every kind of question, mixed — multiple choice, true/false, fill-in-the-blank and short answers you type.'
            : 'Missed and due items first, then new ones. A mix of flashcards and quiz questions.'}</p>
          {usesTypedShort(activity) && shortCount > 0 && (
            <label className="row gap-sm small"><input type="checkbox" checked={includeShort} onChange={(e) => setIncludeShort(e.target.checked)} /> Also ask the {shortCount} short-answer question{shortCount === 1 ? '' : 's'} (you type the answer)</label>
          )}
        </fieldset>
        <fieldset>
          <legend>Length</legend>
          <div className="choice-list">
            <label><input type="radio" name="len" checked={length === 'all'} onChange={() => pickLength('all')} /><span>All ({pool.length})</span></label>
            {LENGTHS.map((l) => <label key={l}><input type="radio" name="len" checked={length === String(l)} onChange={() => pickLength(String(l))} /><span>{l}</span></label>)}
            <label><input type="radio" name="len" checked={length === 'custom'} onChange={() => pickLength('custom')} /><span>Custom</span></label>
            <label><input type="radio" name="len" checked={length === 'open'} onChange={() => pickLength('open')} /><span>Open-ended</span></label>
          </div>
          {length === 'custom' && <input type="number" aria-label="Number of questions" min={1} max={500} value={custom} onChange={(e) => setCustom(Math.max(1, Number(e.target.value) || 1))} style={{ marginTop: 8, maxWidth: 140 }} />}
        </fieldset>
        {activity !== 'flashcards' && (
          <fieldset>
            <legend>Feedback</legend>
            <div className="choice-list">
              <label><input type="radio" name="fb" checked={feedback === 'immediate'} onChange={() => setFeedback('immediate')} /><span>After each question</span></label>
              <label><input type="radio" name="fb" checked={feedback === 'end'} onChange={() => setFeedback('end')} /><span>At the end</span></label>
            </div>
          </fieldset>
        )}
        <p>{pool.length} question(s) available{n !== null && pool.length > n ? `; ${n} will be picked` : ''}. No timer. Stop whenever you like.</p>
        {pool.length === 0 && <p className="notice">Nothing matches this choice. Try “Everything”, or <a href={href('import')}>import material</a>. Only approved questions are used.</p>}
        <button className="btn primary big" disabled={pool.length === 0} onClick={start}>Start</button>
      </div>
    </div>
  );
}
