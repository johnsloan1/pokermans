import { useState } from 'react';
import { useApp, useData, cryptoRand } from '../../app/store';
import { navigate, href } from '../../app/router';
import { loadStudy } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { selectPool, orderPool } from '../../domain/study/session';
import type { Activity, SessionSelection } from '../../domain/study/types';
import { HostLine } from '../../components/Host';
import { AssetImage } from '../../components/art';

const LENGTHS = [5, 10, 20] as const;

export function StudySetup({ query }: { query: URLSearchParams }) {
  const { db, settings, catalog } = useApp();
  const data = useData(loadStudy);
  const [kind, setKind] = useState<SessionSelection['kind']>((query.get('kind') as SessionSelection['kind']) || 'all');
  const [unitIds, setUnitIds] = useState<string[]>(query.get('unit') ? [query.get('unit')!] : []);
  const [subjectId, setSubjectId] = useState('');
  const [activity, setActivity] = useState<Activity>((query.get('activity') as Activity) || 'flashcards');
  const [length, setLength] = useState<string>('10');
  const [custom, setCustom] = useState(15);
  const [feedback, setFeedback] = useState(settings.feedbackDefault);
  if (!data) return null;

  const sel: SessionSelection = { kind, unitIds, subjectId };
  const now = new Date();
  const pool = selectPool(sel, activity, { questions: data.questions, units: data.units, states: data.states, now });
  const n = length === 'open' ? null : length === 'custom' ? custom : Number(length);

  async function start() {
    const ordered = orderPool(pool, activity, data!.states, now, cryptoRand());
    const ids = (n === null ? ordered : ordered.slice(0, n)).map((q) => q.id);
    const s = await repo.createSession(db, { activity, selection: sel, length: n, feedback: activity === 'flashcards' ? 'immediate' : feedback, questionIds: ids });
    navigate(`session/${s.id}`);
  }

  const activeUnits = data.units.filter((u) => !u.archived);
  return (
    <div>
      <h1>Study</h1>
      <HostLine humanId="HUMAN-MUSTARD" screen="quiz" />
      <div className="panel stack">
        <fieldset>
          <legend>What to study</legend>
          <div className="choice-list">
            {([['all', 'Everything'], ['subject', 'A subject'], ['units', 'Chosen units'], ['due', 'Ready for review'], ['missed', 'Missed items'], ['new', 'Not seen yet']] as const).map(([k, l]) => (
              <label key={k}><input type="radio" name="scope" checked={kind === k} onChange={() => setKind(k)} /><span>{l}</span></label>
            ))}
          </div>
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
            <label><input type="radio" name="act" checked={activity === 'review'} onChange={() => setActivity('review')} /><span>Adaptive review</span></label>
          </div>
          <p className="muted small">{activity === 'flashcards' ? 'Recall, reveal, rate yourself.' : activity === 'quiz' ? 'Multiple choice, true/false, fill-in and short answer, graded automatically.' : 'Missed and due items first, then new ones. A mix of flashcards and quiz questions.'}</p>
        </fieldset>
        <fieldset>
          <legend>Length</legend>
          <div className="choice-list">
            {LENGTHS.map((l) => <label key={l}><input type="radio" name="len" checked={length === String(l)} onChange={() => setLength(String(l))} /><span>{l}</span></label>)}
            <label><input type="radio" name="len" checked={length === 'custom'} onChange={() => setLength('custom')} /><span>Custom</span></label>
            <label><input type="radio" name="len" checked={length === 'open'} onChange={() => setLength('open')} /><span>Open-ended</span></label>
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
