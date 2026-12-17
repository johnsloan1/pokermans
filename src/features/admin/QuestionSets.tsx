import { useCallback, useEffect, useRef, useState } from 'react';
import { showDate } from '../../domain/time';
import { ApiError, call, callJson, type Api } from '../../adapters/sync/api';
import { Modal } from '../../components/cards/CardInspect';
import type { QuestionSet } from '../../domain/study/questionSet';

interface SentTo { playerId: string; name: string; sentAt: string; appliedAt: string | null }
interface SetRow { id: string; title: string; subject: string; units: string[]; questions: number; size: number; createdAt: string; sent: SentTo[] }
const FROM: Record<string, string> = { page: 'on the page', key: 'answer key', notes: 'found in the notes', general: 'general knowledge (labelled for the player)' };
const day = (iso: string) => showDate(iso, { day: 'numeric', month: 'short' });

/** Ready-made sets wait here until the admin sends them to the players who need them. */
export function QuestionSets({ api }: { api: Api }) {
  const [sets, setSets] = useState<SetRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ kind: 'send' | 'look' | 'delete'; set: SetRow } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try { setSets((await callJson<{ sets: SetRow[] }>(api, 'GET', '/api/admin/sets')).sets); } catch (e) { setErr((e as Error).message); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  const close = () => { setOpen(null); void load(); };
  const add = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setErr(null);
    try {
      const res = await call(api, 'POST', '/api/admin/sets', { body: f, headers: { 'content-type': 'application/octet-stream' } });
      if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'That file couldn’t be added.');
      await load();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };
  return (
    <div>
      <div className="row gap" style={{ justifyContent: 'space-between' }}>
        <h1>Question sets</h1>
        <button className="btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Adding…' : 'Add a set file'}</button>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Question set file" onChange={(e) => void add(e.target.files?.[0])} />
      </div>
      <p className="muted">Ready-made questions, already written and checked. Sending one uses none of the site’s Claude budget. Nobody gets a set until you send it.</p>
      {err && <p className="form-error" role="alert">{err}</p>}
      {sets?.length === 0 && <div className="panel"><p>No sets yet. Ask Claude to make one from your reviews and put it here, or add a set file yourself.</p></div>}
      {sets?.map((s) => (
        <section key={s.id} className="panel" aria-label={s.title} style={{ marginBottom: 12 }}>
          <h2>{s.title}</h2>
          <p>{s.subject} · {s.questions} questions · added {day(s.createdAt)}</p>
          <p className="small muted">{s.units.join(' · ')}</p>
          {s.sent.length > 0 && <p className="small">Sent to {s.sent.map((x) => `${x.name} (${x.appliedAt ? `arrived ${day(x.appliedAt)}` : 'waiting until they open PokerMans'})`).join(', ')}.</p>}
          <div className="row gap-sm">
            <button className="btn primary" onClick={() => setOpen({ kind: 'send', set: s })}>Send to players</button>
            <button className="btn" onClick={() => setOpen({ kind: 'look', set: s })}>Look at the questions</button>
            <button className="btn ghost" onClick={() => setOpen({ kind: 'delete', set: s })}>Delete</button>
          </div>
        </section>
      ))}
      {open?.kind === 'send' && <SendDialog api={api} set={open.set} onClose={close} />}
      {open?.kind === 'look' && <LookDialog api={api} set={open.set} onClose={close} />}
      {open?.kind === 'delete' && (
        <Modal title={`Delete ${open.set.title}?`} onClose={close}>
          <p>This removes the set from this page. Players who already have it, or have it waiting, keep it.</p>
          <div className="row gap"><button className="btn danger" onClick={async () => { try { await callJson(api, 'DELETE', `/api/admin/sets/${open.set.id}`); } catch (e) { setErr((e as Error).message); } close(); }}>Delete the set</button><button className="btn" onClick={close}>Cancel</button></div>
        </Modal>
      )}
    </div>
  );
}

function SendDialog({ api, set, onClose }: { api: Api; set: SetRow; onClose: () => void }) {
  const [players, setPlayers] = useState<{ id: string; name: string }[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { callJson<{ players: { id: string; name: string }[] }>(api, 'GET', '/api/admin/players').then((r) => setPlayers(r.players)).catch((e) => setErr((e as Error).message)); }, [api]);
  const send = async () => {
    setBusy(true); setErr(null);
    try { await callJson(api, 'POST', `/api/admin/sets/${set.id}/send`, { json: { playerIds: chosen, note } }); onClose(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title={`Send ${set.title}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <fieldset className="stack"><legend>Who gets it?</legend>
          {players?.map((p) => {
            const has = set.sent.filter((x) => x.playerId === p.id).pop();
            return (
              <label key={p.id} className="row gap-sm"><input type="checkbox" checked={chosen.includes(p.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))} /> {p.name}{has && <span className="small muted"> {has.appliedAt ? 'has it already' : 'already waiting for them'}</span>}</label>
            );
          })}
        </fieldset>
        <div><label htmlFor="qs-note">Message (optional)</label><input id="qs-note" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. For Friday's midterm" /></div>
        <p className="small muted">The questions go into their {set.subject} subject the next time they open PokerMans, sorted into {set.units.length === 1 ? 'the unit' : 'the units'} above.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn primary" disabled={busy || !chosen.length}>{busy ? 'Sending…' : chosen.length > 1 ? `Send to ${chosen.length} players` : 'Send'}</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function LookDialog({ api, set, onClose }: { api: Api; set: SetRow; onClose: () => void }) {
  const [full, setFull] = useState<QuestionSet | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { (async () => {
    const res = await call(api, 'GET', `/api/admin/sets/${set.id}`);
    if (!res.ok) throw new Error('Couldn’t open this set.');
    setFull((await res.json()) as QuestionSet);
  })().catch((e) => setErr((e as Error).message)); }, [api, set.id]);
  return (
    <Modal title={set.title} onClose={onClose}>
      {err && <p className="form-error" role="alert">{err}</p>}
      {!full && !err && <p role="status">Loading…</p>}
      {full?.units.map((u) => (
        <details key={u.name} open={full.units.length === 1}>
          <summary><strong>{u.name}</strong> ({u.questions.length})</summary>
          <ol>{u.questions.map((q, i) => (
            <li key={i} style={{ marginBottom: 8 }}>{q.prompt}{q.choices && <div className="small muted">{q.choices.join(' / ')}</div>}<div><strong>{q.answer}</strong> <span className="small muted">({FROM[q.from]})</span></div></li>
          ))}</ol>
        </details>
      ))}
    </Modal>
  );
}
