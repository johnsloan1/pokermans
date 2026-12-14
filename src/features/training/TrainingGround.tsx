import { useMemo, useRef, useState } from 'react';
import { useApp, useData } from '../../app/store';
import { href, navigate, type Route } from '../../app/router';
import { Back } from '../../components/ui';
import { loadStudy } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { nowIso } from '../../adapters/storage/db';
import { PACKS, packInfo, itemOf, packQuestions, popupText, type TrainingPack } from '../../domain/training';
import { SUBJECT_GROUPS } from '../../domain/training/catalog';
import { achievementOf, subjectCorrect, SUBJECT_CARD_CORRECT } from '../../domain/economy/achievements';
import { isArtApproved } from '../../domain/catalog/registries';
import type { StudySession } from '../../domain/study/types';
import { usePack, PackLoading } from './usePack';
import { orderTemplateIds, studySet } from '../../domain/training/study';
import { rewardsConfig } from '../../domain/economy/rewards';
import { PackFigure } from './PackFigure';

export function TrainingGround({ route }: { route: Route }) {
  const id = route.path[1];
  if (id && !packInfo(id)) return <div><Back to="training" label="Training Ground" /><p>That pack wasn't found.</p></div>;
  if (id) return <PackPage id={id} tab={route.query.get('tab') ?? 'explore'} unitId={route.query.get('unit')} />;
  const subjects = [...new Set(PACKS.map((p) => p.subject))];
  return (
    <div>
      <h1>Training Ground</h1>
      <p className="muted">Things you learn by where they are: maps, diagrams, tables and timelines. Explore a picture, practice on it for RP, then add it to one of your units so it joins your study sessions.</p>
      <SubjectCards />
      {subjects.map((subj) => {
        const packs = PACKS.filter((p) => p.subject === subj);
        const topics = [...new Set(packs.map((p) => p.topic))];
        return (
          <section key={subj} className="tg-group">
            <h2>{subj}</h2>
            {topics.map((topic) => (
              <div key={topic} className="stack" style={{ marginBottom: 14 }}>
                <h3 className="small muted" style={{ margin: 0, textTransform: 'uppercase', letterSpacing: '.04em' }}>{topic}</h3>
                <div className="tg-packs">
                  {packs.filter((p) => p.topic === topic).map((p) => (
                    <a key={p.id} className="panel tg-pack" href={href(`training/${p.id}`)}>
                      <span className="tg-icon" aria-hidden="true">{p.icon}</span>
                      <strong>{p.title}</strong>
                      <span className="small">{p.blurb}</span>
                      <span className="small muted">{p.courses.join(' · ')}</span>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}
      <p className="small muted" style={{ marginTop: 16 }}>Each pack downloads the first time you open it. When you import a study guide that covers one of these, PokerMans suggests it.</p>
    </div>
  );
}

/** Progress toward each subject card (achievement cards ACH-002 to ACH-010). */
function SubjectCards() {
  const { catalog } = useApp();
  const data = useData(async (db) => {
    const sessions = (await db.getAll('sessions')) as StudySession[];
    const earned = new Set<string>();
    for (const g of SUBJECT_GROUPS) if (await db.get('meta', `achievement:${g.id}`)) earned.add(g.id);
    return { right: subjectCorrect({ sessions, attempts: await repo.trainingAttempts(db, sessions) }), earned };
  });
  const cards = new Map([...catalog.cards.values()].flatMap((c) => { const a = achievementOf(c); return a ? [[a.id, c] as const] : []; }));
  const rows = SUBJECT_GROUPS.flatMap((g) => { const card = cards.get(g.id); return card ? [{ g, card }] : []; });
  if (!rows.length || !data) return null;
  return (
    <section className="panel tg-subjects" aria-labelledby="tg-subjects-h">
      <h2 id="tg-subjects-h" style={{ marginTop: 0 }}>Subject cards</h2>
      <p className="small muted">Answer {SUBJECT_CARD_CORRECT} different questions right in a subject's practice (no hints) to earn its card. Do it in every subject for the last one. You can't get these in packs or the shop.</p>
      <ul className="tg-subject-list">
        {rows.map(({ g, card }) => {
          // The last card counts subjects; the others count right answers.
          const last = g.id === 'tg-graduate';
          const subjects = rows.filter((r) => r.g.id !== 'tg-graduate');
          const goal = last ? subjects.length : SUBJECT_CARD_CORRECT;
          const n = last ? subjects.filter((r) => (data.right.get(r.g.id) ?? 0) >= SUBJECT_CARD_CORRECT).length : Math.min(goal, data.right.get(g.id) ?? 0);
          const ready = !!card.artAssetId && isArtApproved(catalog.assets.get(card.artAssetId)?.status);
          const status = data.earned.has(g.id) ? 'Earned ✓' : n >= goal ? (ready ? 'Earned!' : 'Done. Card art on the way') : last ? `${n} of ${goal} subjects` : `${n} of ${goal} right`;
          return (
            <li key={g.id} className={data.earned.has(g.id) ? 'tg-subject done' : 'tg-subject'}>
              <strong>{g.title}</strong>
              <span className="small">{card.name}</span>
              <progress max={goal} value={n} aria-label={`${g.title}: ${status}`} />
              <span className="small muted">{status}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const TABS: [string, string][] = [['explore', 'Explore'], ['practice', 'Practice'], ['add', 'Add to my study']];

function PackPage({ id, tab, unitId }: { id: string; tab: string; unitId: string | null }) {
  const { pack, retry } = usePack(id);
  const info = packInfo(id)!;
  const go = (t: string) => navigate(`training/${id}?tab=${t}${unitId ? `&unit=${unitId}` : ''}`);
  return (
    <div>
      <Back to="training" label="Training Ground" />
      <h1>{info.title}</h1>
      <p className="muted">{info.blurb}</p>
      <div className="row gap" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t} className={`btn ${tab === t ? 'primary' : ''}`} onClick={() => go(t)}>{label}</button>)}
      </div>
      {!pack ? <PackLoading id={id} failed={pack === null} onRetry={retry} />
        : tab === 'practice' ? <Practice pack={pack} /> : tab === 'add' ? <AddToStudy pack={pack} presetUnit={unitId} /> : <Explore pack={pack} />}
    </div>
  );
}

/** Phones held upright: suggest turning sideways for wide pictures; offer full screen where the browser can lock sideways. */
function TurnHint({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const orient = (screen as Screen & { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
  const canLock = !!document.fullscreenEnabled && typeof orient?.lock === 'function';
  async function full() {
    try {
      await target.current?.requestFullscreen();
      await orient?.lock?.('landscape');
    } catch { /* Not allowed here (iPhone): turning the phone still works. */ }
  }
  return (
    <div className="tg-turn row gap small" role="note" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="tg-turn-icon" aria-hidden="true">📱</span>
      <span style={{ flex: 1, minWidth: 160 }}>This one is wide. Turn your phone sideways to see it bigger.</span>
      {canLock && <button type="button" className="btn small" onClick={full}>Full screen sideways</button>}
      <button type="button" className="btn ghost small" onClick={() => setHidden(true)}>OK</button>
    </div>
  );
}

function Explore({ pack }: { pack: TrainingPack }) {
  const [sel, setSel] = useState<string | null>(null);
  const [bubble, setBubble] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const item = sel ? itemOf(pack, sel) : undefined;
  // First tap: pick it and show the bubble. Tapping it again hides the bubble; the facts stay.
  const pick = (k: string) => { if (k === sel) setBubble((b) => !b); else { setSel(k); setBubble(true); } };
  const [, , vw, vh] = pack.figure.viewBox;
  const factName: Record<string, string> = {
    symbol: 'Symbol', number: 'Atomic number', mass: 'Atomic mass (amu)', massNumber: 'Mass number (most stable)', state: 'State at room temperature', kind: 'Type',
    family: 'Family', group: 'Group', period: 'Period', valence: 'Valence electrons', capital: 'Capital', code: 'Postal code', region: 'Region', job: 'What it does',
    event: 'What happened', year: 'Year', culture: 'Culture group', border: 'Border', city: 'City on it', span: 'When', start: 'Began', date: 'Date',
    ...pack.factNames,
  };
  return (
    <div className="stack tg-explore" ref={box}>
      <p className="small muted">Tap any {pack.noun} to see what it is; tap it again to hide the label. What to know about it shows below.</p>
      {vw / vh >= 1.4 && <TurnHint target={box} />}
      <PackFigure pack={pack} onPick={pick} selected={sel} popup={item && bubble ? popupText(pack, item) : null} />
      {item && (
        <div className="panel" aria-live="polite">
          <h2 style={{ marginTop: 0 }}>{item.label}</h2>
          {item.aliases?.length ? <p className="small muted">Also called: {item.aliases.join(', ')}</p> : null}
          <dl className="tg-facts">
            {Object.entries(item.facts ?? {}).filter(([k]) => factName[k] && k !== 'job' && k !== 'desc').map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{factName[k]}</dt><dd>{v}</dd></div>)}
          </dl>
          {(item.facts?.job ?? item.facts?.desc ?? item.blurb) && <p>{item.facts?.job ?? item.facts?.desc ?? item.blurb}</p>}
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
          {pack.templates.filter((t) => t.kind !== 'order').map((t) => (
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
  const { db, refresh } = useApp();
  const { templates, keys, ui } = usePicker(pack);
  const pool = useMemo(() => packQuestions(pack, templates, keys), [pack, templates, keys]);
  const [length, setLength] = useState(10);
  const [withChoices, setWithChoices] = useState(false);
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try {
      const unit = await repo.ensureTrainingUnit(db, pack);
      const set = studySet(pack, templates, keys, unit.id, nowIso());
      await repo.addTrainingSet(db, set);
      const ids = shuffle(set.questions.map((q) => q.id)).slice(0, length);
      const activity = withChoices ? 'quiz' : 'test';
      const s = await repo.createSession(db, { activity, selection: { kind: 'custom', questionIds: ids }, length: ids.length, feedback: 'immediate', questionIds: ids, trainingPackId: pack.id });
      refresh();
      navigate(`session/${s.id}`);
    } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      {ui}
      <div className="panel row gap" style={{ alignItems: 'flex-end' }}>
        <div><label htmlFor="tg-len">Questions</label>
          <select id="tg-len" value={length} onChange={(e) => setLength(Number(e.target.value))}>{[5, 10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}<option value={9999}>All ({pool.length})</option></select>
        </div>
        <label className="row gap" style={{ fontWeight: 500 }}><input type="checkbox" checked={withChoices} onChange={(e) => setWithChoices(e.target.checked)} /> Give me choices instead of typing</label>
        <button className="btn primary" disabled={!pool.length || busy} onClick={start}>Start</button>
      </div>
      {pack.templates.some((t) => t.kind === 'order') && <OrderPuzzle pack={pack} />}
      <TrainingRewards />
      <p className="small muted">Every answer earns RP, just like Study. The questions you practice are saved in a “{pack.title} (Training Ground)” unit, so they come back for review later and show up in Study too.</p>
    </div>
  );
}

function TrainingRewards() {
  const tg = rewardsConfig.trainingGround;
  return (
    <p className="small notice" style={{ margin: 0 }}>
      🏅 Finish a set: <strong>+{tg.completion[0]} RP</strong> the first time, then +{tg.completion.slice(1).join(', +')} RP after that.
      Get a set of {tg.perfectMinQuestions} or more all right on the first try for a one-time <strong>+{tg.perfect} RP</strong>.
    </p>
  );
}

/** Timelines: tap the items in order. Earns RP like a question (a few puzzles a day per pack). */
function OrderPuzzle({ pack }: { pack: TrainingPack }) {
  const { db, refresh, toast, settings } = useApp();
  const t = pack.templates.find((x) => x.kind === 'order')!;
  // The right order is the template's key list if it has one, otherwise the pack's own order.
  const pool = t.keys ? t.keys.map((k) => itemOf(pack, k)!).filter(Boolean) : pack.items;
  const deal = () => shuffle(shuffle(pool).slice(0, Math.min(5, pool.length)));
  const [cards, setCards] = useState(deal);
  const [picked, setPicked] = useState<string[]>([]);
  const [done, setDone] = useState<null | boolean>(null);
  const rank = (k: string) => pool.findIndex((i) => i.key === k);
  const right = [...cards].sort((a, b) => rank(a.key) - rank(b.key)).map((c) => c.key);
  async function check(order: string[]) {
    const ok = order.every((k, i) => k === right[i]);
    setDone(ok);
    const g = await repo.grantTrainingPuzzle(db, pack.id, ok);
    refresh();
    if (g.length && !settings.hideRewards) toast(`+${g.reduce((n, e) => n + e.delta, 0)} RP: ${g.map((e) => e.label).join(' · ')}`);
  }
  function tap(k: string) {
    if (done !== null || picked.includes(k)) return;
    const next = [...picked, k];
    setPicked(next);
    if (next.length === cards.length) void check(next);
  }
  return (
    <div className="panel stack">
      <h2 style={{ margin: 0 }}>🧩 {t.title}</h2>
      <p style={{ margin: 0 }}>{t.prompt} Tap them one at a time.</p>
      <div className="row gap">
        {cards.map((c) => {
          const n = picked.indexOf(c.key);
          const wrong = done === false && n >= 0 && right[n] !== c.key;
          return <button key={c.key} className={`btn ${n >= 0 ? 'primary' : ''}`} style={wrong ? { outline: '3px solid #d32f2f' } : undefined} onClick={() => tap(c.key)} disabled={done !== null}>{n >= 0 ? `${n + 1}. ` : ''}{c.label}</button>;
        })}
      </div>
      {done === null && picked.length > 0 && <div><button className="btn ghost small" onClick={() => setPicked([])}>Start over</button></div>}
      {done !== null && (
        <div className={`answer-box ${done ? 'good' : 'bad'}`} aria-live="polite">
          <strong>{done ? 'All in order!' : 'Not quite.'}</strong> The right order: {right.map((k) => itemOf(pack, k)!.label).join(' → ')}.
          <div className="row gap" style={{ marginTop: 8 }}><button className="btn primary" onClick={() => { setCards(deal()); setPicked([]); setDone(null); }}>Another one</button></div>
        </div>
      )}
      {done !== null && <PackFigure pack={pack} marks={Object.fromEntries(cards.map((c) => [c.key, 'answer' as const]))} />}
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
  const all = [...templates, ...orderTemplateIds(pack)];
  const count = studySet(pack, all, keys, unitId || 'new', '').questions.length;
  async function add() {
    setBusy(true);
    try {
      let target = unitId;
      if (!target) {
        const subj = data!.subjects.find((s) => s.name.toLowerCase() === pack.subject.toLowerCase()) ?? await repo.putSubject(db, pack.subject);
        target = (await repo.putUnit(db, subj.id, pack.title)).id;
      }
      const added = await repo.addTrainingSet(db, studySet(pack, all, keys, target, nowIso()), true);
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
