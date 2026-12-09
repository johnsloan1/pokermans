import { useMemo, useState } from 'react';
import { useApp, useData } from '../../app/store';
import { href, navigate, type Route } from '../../app/router';
import { Back } from '../../components/ui';
import { loadStudy } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { nowIso } from '../../adapters/storage/db';
import { TRAINING_PACKS, packById, itemOf, packQuestions, gradePackAnswer, type PackQuestion, type TrainingPack } from '../../domain/training';
import { studySet } from '../../domain/training/study';
import { PackFigure, type Mark } from './PackFigure';

export function TrainingGround({ route }: { route: Route }) {
  const pack = route.path[1] ? packById(route.path[1]) : undefined;
  if (route.path[1] && !pack) return <div><Back to="training" label="Training Ground" /><p>That pack wasn't found.</p></div>;
  if (pack) return <PackPage pack={pack} tab={route.query.get('tab') ?? 'explore'} unitId={route.query.get('unit')} />;
  return (
    <div>
      <h1>Training Ground</h1>
      <p className="muted">Things you learn by where they are: maps, diagrams and tables. Explore a picture, practice on it, then add it to one of your units so it joins your study sessions.</p>
      <div className="tg-packs">
        {TRAINING_PACKS.map((p) => (
          <a key={p.id} className="panel tg-pack" href={href(`training/${p.id}`)}>
            <PackFigure pack={p} title={`${p.title} preview`} zoomable={false} />
            <strong>{p.title}</strong>
            <span className="small muted">{p.subject} · {p.courses.join(', ')}</span>
            <span className="small">{p.blurb}</span>
          </a>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 16 }}>More packs are on the way. When you import a study guide that covers one of these, PokerMans suggests it.</p>
    </div>
  );
}

const TABS: [string, string][] = [['explore', 'Explore'], ['practice', 'Practice'], ['add', 'Add to my study']];

function PackPage({ pack, tab, unitId }: { pack: TrainingPack; tab: string; unitId: string | null }) {
  const go = (t: string) => navigate(`training/${pack.id}?tab=${t}${unitId ? `&unit=${unitId}` : ''}`);
  return (
    <div>
      <Back to="training" label="Training Ground" />
      <h1>{pack.title}</h1>
      <p className="muted">{pack.blurb}</p>
      <div className="row gap" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={`btn ${tab === id ? 'primary' : ''}`} onClick={() => go(id)}>{label}</button>)}
      </div>
      {tab === 'practice' ? <Practice pack={pack} /> : tab === 'add' ? <AddToStudy pack={pack} presetUnit={unitId} /> : <Explore pack={pack} />}
    </div>
  );
}

function Explore({ pack }: { pack: TrainingPack }) {
  const [sel, setSel] = useState<string | null>(null);
  const item = sel ? itemOf(pack, sel) : undefined;
  const factName: Record<string, string> = {
    symbol: 'Symbol', number: 'Atomic number', mass: 'Atomic mass (amu)', massNumber: 'Mass number (most stable)', state: 'State at room temperature', kind: 'Type',
    family: 'Family', group: 'Group', period: 'Period', valence: 'Valence electrons', capital: 'Capital', code: 'Postal code', region: 'Region', job: 'What it does',
  };
  return (
    <div className="stack">
      <p className="small muted">Click any {pack.noun} to see what to know about it.</p>
      <PackFigure pack={pack} onPick={setSel} selected={sel} />
      {item && (
        <div className="panel" aria-live="polite">
          <h2 style={{ marginTop: 0 }}>{item.label}</h2>
          {item.aliases?.length ? <p className="small muted">Also called: {item.aliases.join(', ')}</p> : null}
          <dl className="tg-facts">
            {Object.entries(item.facts ?? {}).filter(([k]) => factName[k] && !(k === 'job')).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{factName[k]}</dt><dd>{v}</dd></div>)}
          </dl>
          {item.facts?.job && <p>{item.facts.job}</p>}
        </div>
      )}
    </div>
  );
}

/** Templates and a subset picker shared by Practice and Add. */
function usePicker(pack: TrainingPack) {
  const [templates, setTemplates] = useState<string[]>(() => pack.templates.filter((t) => t.default).map((t) => t.id));
  const [subset, setSubset] = useState(pack.subsets?.[0]?.id ?? '');
  const keys = pack.subsets?.find((s) => s.id === subset)?.keys;
  const ui = (
    <div className="panel stack">
      {pack.subsets && (
        <div><label htmlFor="tg-subset">Which {pack.noun}s</label>
          <select id="tg-subset" value={subset} onChange={(e) => setSubset(e.target.value)}>
            {pack.subsets.map((s) => <option key={s.id} value={s.id}>{s.title} ({s.keys.length})</option>)}
          </select>
        </div>
      )}
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>What to practice</legend>
        <div className="tg-chips">
          {pack.templates.map((t) => (
            <label key={t.id}><input type="checkbox" checked={templates.includes(t.id)} onChange={(e) => setTemplates((cur) => (e.target.checked ? [...cur, t.id] : cur.filter((x) => x !== t.id)))} /> {t.title}</label>
          ))}
        </div>
      </fieldset>
    </div>
  );
  return { templates, keys, ui };
}

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

function Practice({ pack }: { pack: TrainingPack }) {
  const { templates, keys, ui } = usePicker(pack);
  const pool = useMemo(() => packQuestions(pack, templates, keys), [pack, templates, keys]);
  const [length, setLength] = useState(10);
  const [withChoices, setWithChoices] = useState(false);
  const [run, setRun] = useState<PackQuestion[] | null>(null);
  if (run) return <PracticeRun pack={pack} questions={run} pool={pool} withChoices={withChoices} onDone={() => setRun(null)} />;
  return (
    <div className="stack">
      {ui}
      <div className="panel row gap" style={{ alignItems: 'flex-end' }}>
        <div><label htmlFor="tg-len">Questions</label>
          <select id="tg-len" value={length} onChange={(e) => setLength(Number(e.target.value))}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}<option value={9999}>All ({pool.length})</option></select>
        </div>
        <label className="row gap" style={{ fontWeight: 500 }}><input type="checkbox" checked={withChoices} onChange={(e) => setWithChoices(e.target.checked)} /> Give me choices instead of typing</label>
        <button className="btn primary" disabled={!pool.length} onClick={() => setRun(shuffle(pool).slice(0, length))}>Start</button>
      </div>
      <p className="small muted">Practice here is just for you: no score is saved. To earn RP and get spaced review, add the pack to a unit and study it from Study.</p>
    </div>
  );
}

function PracticeRun({ pack, questions, pool, withChoices, onDone }: { pack: TrainingPack; questions: PackQuestion[]; pool: PackQuestion[]; withChoices: boolean; onDone: () => void }) {
  const [i, setI] = useState(0);
  const [response, setResponse] = useState('');
  const [checked, setChecked] = useState<null | boolean>(null);
  const [right, setRight] = useState(0);
  const q = questions[i];
  const choices = useMemo(() => {
    if (!q || q.kind === 'locate') return null;
    if (q.choices) return q.choices;
    if (!withChoices) return null;
    const others = shuffle([...new Set(pool.filter((p) => p.figure.templateId === q.figure.templateId && p.answer !== q.answer).map((p) => p.answer))]).slice(0, 3);
    return shuffle([q.answer, ...others]);
  }, [q, pool, withChoices]);
  if (!q) {
    return (
      <div className="panel stack">
        <h2 style={{ marginTop: 0 }}>{right} of {questions.length} right</h2>
        <div className="row gap"><button className="btn primary" onClick={onDone}>Practice again</button></div>
      </div>
    );
  }
  const check = (r: string) => { const ok = gradePackAnswer(q, r); setResponse(r); setChecked(ok); if (ok) setRight((n) => n + 1); };
  const next = () => { setI((n) => n + 1); setResponse(''); setChecked(null); };
  const marks: Record<string, Mark> = {};
  if (q.kind === 'locate' && checked !== null) { if (!checked) { marks[response] = 'wrong'; marks[q.answer] = 'answer'; } else marks[q.answer] = 'right'; }
  const showItem = q.figure.highlight || (checked !== null && q.kind !== 'locate');
  return (
    <div className="stack">
      <p className="small muted">Question {i + 1} of {questions.length} · {right} right</p>
      <h2 style={{ margin: 0 }}>{q.prompt}</h2>
      <PackFigure
        key={q.id}
        pack={pack}
        highlight={showItem && q.kind !== 'locate' ? q.figure.itemKey : null}
        showLabels={q.kind === 'fact' || checked !== null}
        onPick={q.kind === 'locate' && checked === null ? check : undefined}
        marks={marks}
      />
      {q.kind !== 'locate' && checked === null && (
        choices
          ? <div className="mcq">{choices.map((c) => <button key={c} className="btn" onClick={() => check(c)}>{c}</button>)}</div>
          : <form className="row gap" onSubmit={(e) => { e.preventDefault(); if (response.trim()) check(response); }}>
              <input aria-label="Your answer" autoComplete="off" autoFocus value={response} onChange={(e) => setResponse(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
              <button className="btn primary" disabled={!response.trim()}>Check</button>
              <button type="button" className="btn" onClick={() => check('')}>I don't know</button>
            </form>
      )}
      {checked !== null && (
        <div className={`answer-box ${checked ? 'good' : 'bad'}`} aria-live="polite">
          <strong>{checked ? 'Right!' : 'Not quite.'}</strong>{' '}
          {q.kind === 'locate' ? (checked ? '' : `That was ${itemOf(pack, response)?.label ?? 'something else'}. The answer is outlined.`) : `Answer: ${q.answer}`}
          <br /><span className="small">{q.rationale}</span>
          <div className="row gap" style={{ marginTop: 8 }}><button className="btn primary" autoFocus onClick={next}>Next</button></div>
        </div>
      )}
    </div>
  );
}

function AddToStudy({ pack, presetUnit }: { pack: TrainingPack; presetUnit: string | null }) {
  const { db, refresh, toast } = useApp();
  const data = useData(loadStudy);
  const { templates, keys, ui } = usePicker(pack);
  const [unitId, setUnitId] = useState(presetUnit ?? '');
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const units = data.units.filter((u) => !u.archived);
  const subjectName = (id: string) => data.subjects.find((s) => s.id === id)?.name ?? '';
  const count = unitId ? studySet(pack, templates, keys, unitId, '').questions.length : packQuestions(pack, templates, keys).length;
  async function add() {
    setBusy(true);
    try {
      let target = unitId;
      if (!target) {
        const subj = data!.subjects.find((s) => s.name.toLowerCase() === pack.subject.toLowerCase()) ?? await repo.putSubject(db, pack.subject);
        target = (await repo.putUnit(db, subj.id, pack.title)).id;
      }
      const added = await repo.addTrainingSet(db, studySet(pack, templates, keys, target, nowIso()));
      refresh();
      toast(added ? `Added ${added} question${added === 1 ? '' : 's'}.` : 'Those questions are already in that unit.');
      navigate(`study?unit=${target}`);
    } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      {ui}
      <div className="panel stack">
        <div><label htmlFor="tg-unit">Add to</label>
          <select id="tg-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">A new unit: “{pack.title}” in {pack.subject}</option>
            {units.map((u) => <option key={u.id} value={u.id}>{subjectName(u.subjectId)} · {u.name}</option>)}
          </select>
        </div>
        <div className="row gap"><button className="btn primary" disabled={busy || !count} onClick={add}>Add {count} question{count === 1 ? '' : 's'}</button></div>
        <p className="small muted">They join that unit's Flashcards, Practice Tests and Adaptive review, earn RP like any other question, and come back for review on schedule.</p>
      </div>
    </div>
  );
}
