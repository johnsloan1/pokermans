import { ACTIVITY_LABEL } from '../../domain/study/types';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, call, callJson, gunzip, type Api } from '../../adapters/sync/api';
import type { PlayerSummary } from '../../adapters/sync/sync';
import { buildCatalog } from '../../domain/catalog/loader';
import { baseBundle, shippedExpansions } from '../../domain/catalog/shipped';
import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { giftPackReady, isCollectible, isGiftOnly, packDefinitions, packOnSale } from '../../domain/economy/packs';
import { isEarnedOnly } from '../../domain/economy/achievements';
import { balanceOf, defaultDirectPrice, defaultExchangeValue, LEGENDARY_PRICE_KEY, type LedgerEntry } from '../../domain/economy/rewards';
import { cleanPrices, MAX_PRICE, type ShopPrices } from '../../domain/economy/prices';
import { formatInfo, registries } from '../../domain/catalog/registries';
import type { Attempt, Question, StudySession, Subject, Unit } from '../../domain/study/types';
import type { Ownership, PackInstance } from '../../adapters/storage/repo';
import { CardFront } from '../../components/cards/CardFront';
import { CardInspect, Modal } from '../../components/cards/CardInspect';
import { useRoute, href } from '../../app/router';
import { QuestionSets } from './QuestionSets';
import { ACCEPT_FILES } from '../../adapters/document/readFiles';

interface PlayerRow {
  id: string; name: string; createdAt: string; lastSeenAt: string | null; lockedUntil: string | null;
  rev: number | null; savedAt: string | null; size: number | null; summary: Partial<PlayerSummary> | null; pendingGrants: number; alertDevices?: number; pendingMaterials?: number;
}
interface GrantRow { id: string; kind: 'rp' | 'pack' | 'card'; amount: number; packDefId: string | null; cardId?: string | null; note: string | null; createdAt: string; availableAt?: string | null; notifiedAt?: string | null; appliedAt: string | null }

const when = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400_000);
  const date = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return days <= 0 ? `today ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : days === 1 ? 'yesterday' : `${date} (${days} days ago)`;
};
const pct = (a?: number, b?: number) => (a !== undefined && b ? `${Math.round((a / b) * 100)}%` : '—');

/** Admin page: players, their progress and libraries, gifts, and the full card catalog. */
export function AdminApp({ api, serverMode }: { api: Api; serverMode: boolean | null }) {
  const [state, setState] = useState<'checking' | 'out' | 'in' | 'unconfigured'>('checking');
  const route = useRoute();
  const catalog = useMemo(() => buildCatalog([baseBundle(), ...shippedExpansions()]).catalog, []);

  const check = useCallback(async () => {
    try {
      const r = await callJson<{ admin: boolean; configured: boolean }>(api, 'GET', '/api/admin/me');
      setState(r.admin ? 'in' : r.configured ? 'out' : 'unconfigured');
    } catch { setState('out'); }
  }, [api]);
  useEffect(() => { if (serverMode) check(); }, [serverMode, check]);

  if (serverMode === null) return <div className="loading" role="status">Loading…</div>;
  if (serverMode === false) return (
    <AdminFrame><div className="panel"><h1>Admin</h1><p>The admin page needs the PokerMans server. It works on the live site, not on this copy.</p><a className="btn" href={href('')}>Back to the game</a></div></AdminFrame>
  );
  if (state === 'checking') return <div className="loading" role="status">Loading…</div>;
  if (state === 'unconfigured') return <AdminFrame><div className="panel"><h1>Admin</h1><p>The admin password hasn't been set on the server yet.</p></div></AdminFrame>;
  if (state === 'out') return <AdminLogin api={api} onIn={() => setState('in')} />;

  const [, section, id] = route.path;
  const signOut = async () => { await call(api, 'POST', '/api/admin/logout'); setState('out'); };
  let page: ReactNode;
  if (section === 'player' && id) page = <PlayerDetail api={api} playerId={id} catalog={catalog} />;
  else if (section === 'catalog') page = <CatalogView catalog={catalog} />;
  else if (section === 'sets') page = <QuestionSets api={api} />;
  else if (section === 'ai') page = <AiSettings api={api} />;
  else if (section === 'prices') page = <PriceSettings api={api} catalog={catalog} />;
  else if (section === 'inbox') page = <Inbox api={api} />;
  else page = <Players api={api} catalog={catalog} />;
  return <AdminFrame onSignOut={signOut} current={section ?? ''}>{page}</AdminFrame>;
}

function AdminFrame({ children, onSignOut, current }: { children: ReactNode; onSignOut?: () => void; current?: string }) {
  const tabs: [string, string][] = [['', 'Players'], ['sets', 'Question sets'], ['inbox', 'Inbox'], ['ai', 'AI reading'], ['prices', 'Shop prices'], ['catalog', 'Cards & creatures']];
  return (
    <div className="admin">
      <header className="admin-top">
        <span className="signin-logo small-logo">Poker<span>Mans</span> <em>admin</em></span>
        {onSignOut && (
          <nav aria-label="Admin" className="row gap">
            {tabs.map(([to, label]) => <a key={to} className="btn ghost" aria-current={current === to || (to === '' && current === 'player') ? 'page' : undefined} href={href(to ? `admin/${to}` : 'admin')}>{label}</a>)}
            <a className="btn ghost" href={href('')}>Open the game</a>
            <button className="btn" onClick={onSignOut}>Sign out</button>
          </nav>
        )}
      </header>
      <main id="main" tabIndex={-1} className="admin-main">{children}</main>
    </div>
  );
}

function AdminLogin({ api, onIn }: { api: Api; onIn: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await callJson(api, 'POST', '/api/admin/login', { json: { password: pw } }); onIn(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Sign-in failed.'); setPw(''); }
    finally { setBusy(false); }
  };
  return (
    <div className="signin-wrap">
      <form className="panel signin stack" onSubmit={submit}>
        <h1 className="signin-logo">Poker<span>Mans</span> <em>admin</em></h1>
        <div><label htmlFor="ad-pw">Admin password</label><input id="ad-pw" className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn primary big" disabled={busy || !pw}>{busy ? 'Checking…' : 'Sign in'}</button>
        <a className="small" href={href('')}>Back to the game</a>
      </form>
    </div>
  );
}

// ---------------- players ----------------
function Players({ api, catalog }: { api: Api; catalog: Catalog }) {
  const [rows, setRows] = useState<PlayerRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);
  const load = useCallback(async () => {
    try { setRows((await callJson<{ players: PlayerRow[] }>(api, 'GET', '/api/admin/players')).players); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  const close = () => { setDialog(null); load(); };

  return (
    <div>
      <div className="row gap" style={{ justifyContent: 'space-between' }}>
        <h1>Players</h1>
        <button className="btn primary" onClick={() => setDialog(<AddPlayer api={api} onClose={close} />)}>+ Add a player</button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      {rows && rows.length === 0 && <div className="panel"><p>No players yet. Add one, then tell them their first name and PIN.</p></div>}
      {rows && rows.length > 0 && (
        <div className="table-wrap panel panel-tight">
          <table className="data-table">
            <thead><tr><th>Name</th><th>Last played</th><th>RP</th><th>Cards</th><th>Questions</th><th>Answered</th><th>Correct</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {rows.map((p) => {
                const s = p.summary ?? {};
                return (
                  <tr key={p.id}>
                    <td><a href={href(`admin/player/${p.id}`)}><strong>{p.name}</strong></a>{p.lockedUntil && Date.parse(p.lockedUntil) > Date.now() && <span className="chip warn"> locked</span>}{p.pendingGrants > 0 && <span className="chip"> {p.pendingGrants} gift(s) waiting</span>}{(p.pendingMaterials ?? 0) > 0 && <span className="chip"> study material waiting</span>}{(p.alertDevices ?? 0) > 0 && <span className="chip" title="Gift alerts are on for at least one of their devices"> 🔔</span>}</td>
                    <td>{when(p.lastSeenAt)}</td>
                    <td>{s.balance ?? '—'}{s.totalEarned !== undefined && <span className="small muted"> / {s.totalEarned} earned</span>}</td>
                    <td>{s.uniqueCards ?? '—'}{s.demoMode && <span className="chip demo"> DEMO</span>}</td>
                    <td>{s.questions ?? '—'}</td>
                    <td>{s.attempts ?? '—'}</td>
                    <td>{pct(s.correct, s.attempts)}</td>
                    <td className="row gap-sm nowrap">
                      <button className="btn" onClick={() => setDialog(<GiftDialog api={api} player={p} catalog={catalog} onClose={close} />)}>Gift</button>
                      <button className="btn" onClick={() => setDialog(<PinDialog api={api} player={p} onClose={close} />)}>Reset PIN</button>
                      <button className="btn" onClick={() => setDialog(<ResetDialog api={api} player={p} onClose={close} />)}>Reset progress</button>
                      <button className="btn danger" onClick={() => setDialog(<DeleteDialog api={api} player={p} onClose={close} />)}>Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">Figures come from each player's last online save. Players see gifts the next time their game syncs (opening the app, or within a few minutes). 🔔 means gift alerts are on for one of their devices: they get a notification when a gift is ready (scheduled gifts within about 10 minutes of their time).</p>
      {dialog}
    </div>
  );
}

function useSubmit(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); onDone(); } catch (e) { setErr(e instanceof Error ? e.message : 'Failed.'); } finally { setBusy(false); }
  };
  return { busy, err, run };
}

function PinFields({ pin, setPin, pin2, setPin2 }: { pin: string; setPin: (v: string) => void; pin2: string; setPin2: (v: string) => void }) {
  const clean = (v: string) => v.replace(/\D/g, '').slice(0, 8);
  return (
    <>
      <div><label htmlFor="pf-1">PIN (4 to 8 digits)</label><input id="pf-1" className="input pin-input" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(clean(e.target.value))} required /></div>
      <div><label htmlFor="pf-2">Type the PIN again</label><input id="pf-2" className="input pin-input" type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(clean(e.target.value))} required /></div>
      {pin2.length >= 4 && pin !== pin2 && <p className="form-error">The two PINs don't match.</p>}
    </>
  );
}

function AddPlayer({ api, onClose }: { api: Api; onClose: () => void }) {
  const [name, setName] = useState(''); const [pin, setPin] = useState(''); const [pin2, setPin2] = useState('');
  const { busy, err, run } = useSubmit(onClose);
  const ok = name.trim() && pin.length >= 4 && pin === pin2;
  return (
    <Modal title="Add a player" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (ok) run(() => callJson(api, 'POST', '/api/admin/players', { json: { name, pin } })); }}>
        <div><label htmlFor="ap-name">First name</label><input id="ap-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required autoFocus /></div>
        <PinFields pin={pin} setPin={setPin} pin2={pin2} setPin2={setPin2} />
        <p className="small muted">Two players with the same first name? Add a last initial, like "Sam B".</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn primary" disabled={!ok || busy}>Add player</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function PinDialog({ api, player, onClose }: { api: Api; player: PlayerRow; onClose: () => void }) {
  const [pin, setPin] = useState(''); const [pin2, setPin2] = useState('');
  const { busy, err, run } = useSubmit(onClose);
  const ok = pin.length >= 4 && pin === pin2;
  return (
    <Modal title={`New PIN for ${player.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (ok) run(() => callJson(api, 'POST', `/api/admin/players/${player.id}/pin`, { json: { pin } })); }}>
        <PinFields pin={pin} setPin={setPin} pin2={pin2} setPin2={setPin2} />
        <p className="small muted">This also unlocks the player and signs them out everywhere. Their game is kept.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn primary" disabled={!ok || busy}>Set PIN</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function ResetDialog({ api, player, onClose }: { api: Api; player: PlayerRow; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const { busy, err, run } = useSubmit(onClose);
  const ok = typed.trim().toLowerCase() === player.name.toLowerCase();
  return (
    <Modal title={`Reset ${player.name}'s progress?`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (ok) run(() => callJson(api, 'POST', `/api/admin/players/${player.id}/reset`)); }}>
        <p>{player.name} starts over as a new player: study material, uploaded files, progress, Research Points, cards and gifts not yet opened are all removed, online and on each of their devices the next time it connects. <strong>It cannot be undone.</strong></p>
        <p className="small muted">Kept: their name, PIN, sign-ins and gift alerts. Next time they open PokerMans they get the welcome screen.</p>
        <div><label htmlFor="reset-name">Type <strong>{player.name}</strong> to confirm</label><input id="reset-name" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn danger" disabled={!ok || busy}>Reset progress</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function DeleteDialog({ api, player, onClose }: { api: Api; player: PlayerRow; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const { busy, err, run } = useSubmit(onClose);
  const ok = typed.trim().toLowerCase() === player.name.toLowerCase();
  return (
    <Modal title={`Delete ${player.name}?`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (ok) run(() => callJson(api, 'DELETE', `/api/admin/players/${player.id}`)); }}>
        <p>This permanently deletes {player.name}'s online save: study material, progress, Research Points and cards. <strong>It cannot be undone.</strong></p>
        <div><label htmlFor="del-name">Type <strong>{player.name}</strong> to confirm</label><input id="del-name" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn danger" disabled={!ok || busy}>Delete permanently</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

/** A Date as the value of an <input type="datetime-local"> (local time, to the minute). */
function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function GiftDialog({ api, player, catalog, onClose }: { api: Api; player: { id: string; name: string }; catalog: Catalog; onClose: () => void }) {
  const packs = packDefinitions.filter((p) => packOnSale(catalog, p, 'production') || giftPackReady(catalog, p));
  // Cards a player can hold: released cards, earned-only (achievement) cards, and planned ones (those only arrive while the player is in demo mode).
  const cards = useMemo(() => [...catalog.cards.values()].filter((c) => isCollectible(c, 'demo') || isEarnedOnly(c) || isGiftOnly(c)).sort((a, b) => a.setId.localeCompare(b.setId) || a.collectorNumber - b.collectorNumber), [catalog]);
  const [kind, setKind] = useState<'rp' | 'pack' | 'card'>('rp');
  const [amount, setAmount] = useState(25);
  const [packDefId, setPackDefId] = useState(packs[0]?.packDefId ?? '');
  const [search, setSearch] = useState('');
  const shown = cards.filter((c) => !search.trim() || `${c.cardId} ${c.name} ${c.rarity} ${c.format}`.toLowerCase().includes(search.trim().toLowerCase()));
  const [cardId, setCardId] = useState(cards[0]?.cardId ?? '');
  const card = catalog.cards.get(cardId);
  const [note, setNote] = useState('');
  const [later, setLater] = useState(false);
  const [sendAt, setSendAt] = useState(() => { const d = new Date(Date.now() + 86_400_000); d.setHours(8, 0, 0, 0); return toLocalInput(d); });
  const { busy, err, run } = useSubmit(onClose);
  const max = kind === 'rp' ? 10000 : kind === 'card' ? 10 : 20;
  const pick = (k: typeof kind) => { setKind(k); setAmount(k === 'rp' ? 25 : 1); };
  return (
    <Modal title={`Gift for ${player.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => callJson(api, 'POST', `/api/admin/players/${player.id}/grants`, { json: { kind, amount, packDefId: kind === 'pack' ? packDefId : undefined, cardId: kind === 'card' ? cardId : undefined, note, sendAt: later ? new Date(sendAt).toISOString() : undefined } })); }}>
        <fieldset className="row gap"><legend className="sr-only">Gift type</legend>
          <label className="row gap-sm"><input type="radio" name="gk" checked={kind === 'rp'} onChange={() => pick('rp')} /> Research Points</label>
          <label className="row gap-sm"><input type="radio" name="gk" checked={kind === 'pack'} onChange={() => pick('pack')} /> Packs</label>
          <label className="row gap-sm"><input type="radio" name="gk" checked={kind === 'card'} onChange={() => pick('card')} /> A card</label>
        </fieldset>
        {kind === 'pack' && <div><label htmlFor="g-pack">Pack</label><select id="g-pack" value={packDefId} onChange={(e) => setPackDefId(e.target.value)}>{packs.map((p) => <option key={p.packDefId} value={p.packDefId}>{p.label} ({p.giftOnly ? 'gift only' : `${p.cost} RP value`})</option>)}</select></div>}
        {kind === 'card' && (
          <div className="stack">
            <div><label htmlFor="g-find">Find a card</label><input id="g-find" value={search} onChange={(e) => { setSearch(e.target.value); const first = cards.find((c) => `${c.cardId} ${c.name} ${c.rarity} ${c.format}`.toLowerCase().includes(e.target.value.trim().toLowerCase())); if (first) setCardId(first.cardId); }} placeholder="Name, number or rarity" /></div>
            <div><label htmlFor="g-card">Card</label><select id="g-card" value={cardId} onChange={(e) => setCardId(e.target.value)}>{shown.map((c) => <option key={c.cardId} value={c.cardId}>{c.cardId} {c.name} · {c.rarity} · {c.format}{c.availability === 'planned' ? ' (not released: demo mode only)' : isEarnedOnly(c) ? ' (earned-only card)' : isGiftOnly(c) ? ' (gift-only card)' : ''}</option>)}</select></div>
            {card && <div style={{ maxWidth: 220 }}><CardFront card={card} catalog={catalog} /></div>}
          </div>
        )}
        <div><label htmlFor="g-amt">{kind === 'rp' ? 'How many RP' : kind === 'card' ? 'How many copies' : 'How many packs'}</label><input id="g-amt" type="number" min={1} max={max} value={amount} onChange={(e) => setAmount(Math.min(max, Math.max(1, Math.floor(Number(e.target.value) || 1))))} /></div>
        <div><label htmlFor="g-note">Message (optional)</label><input id="g-note" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Great work on the chemistry unit" /></div>
        <fieldset className="stack"><legend>When</legend>
          <label className="row gap-sm"><input type="radio" name="gw" checked={!later} onChange={() => setLater(false)} /> Now</label>
          <label className="row gap-sm"><input type="radio" name="gw" checked={later} onChange={() => setLater(true)} /> Later:
            <input type="datetime-local" aria-label="Send at" value={sendAt} min={toLocalInput(new Date())} disabled={!later} onChange={(e) => setSendAt(e.target.value)} /></label>
          {later && <p className="small muted">Your local time. It stays hidden from {player.name} until then.</p>}
        </fieldset>
        <p className="small muted">The gift comes from the game, not from you, and shows up in {player.name}'s game next time it syncs; if they have gift alerts on, their device gets a notification. {kind === 'card' ? 'Each copy arrives as a one-card gift pack they open, so the card stays a surprise until then.' : 'Packs open with cards from whichever collection they\'re using (DEMO cards while demo mode is on).'}</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn primary" disabled={busy || (kind === 'card' && !card) || (later && !Number.isFinite(Date.parse(sendAt)))}>Send gift</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

// ---------------- study material for a player ----------------
interface MaterialRow { id: string; subject: string; unit: string | null; note: string | null; fileCount: number; createdAt: string; readyAt: string | null; appliedAt: string | null }
const MATERIAL_MAX_FILES = 20;
const MATERIAL_MAX_BYTES = 30_000_000;

function MaterialDialog({ api, player, subjects, onClose }: { api: Api; player: { id: string; name: string }; subjects: string[]; onClose: () => void }) {
  const [subject, setSubject] = useState('');
  const [unit, setUnit] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const { busy, err, run } = useSubmit(onClose);
  const tooBig = files.find((f) => f.size > MATERIAL_MAX_BYTES);
  const send = () => run(async () => {
    if (!subject.trim()) throw new Error('Type the subject first.');
    if (!files.length) throw new Error('Choose at least one file.');
    if (files.length > MATERIAL_MAX_FILES) throw new Error(`Send up to ${MATERIAL_MAX_FILES} files at a time.`);
    if (tooBig) throw new Error(`${tooBig.name} is over 30 MB.`);
    const { id } = await callJson<{ id: string }>(api, 'POST', `/api/admin/players/${player.id}/materials`, { json: { subject, unit, note, files: files.map((f) => ({ name: f.name, type: f.type })) } });
    try {
      for (const [i, f] of files.entries()) {
        setProgress(`Uploading ${i + 1} of ${files.length}: ${f.name}`);
        const res = await call(api, 'PUT', `/api/admin/materials/${id}/files/${i}`, { body: f, headers: { 'content-type': 'application/octet-stream' } });
        if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Couldn't upload ${f.name}.`);
      }
    } catch (e) {
      // Don't leave half an upload waiting for the player.
      await call(api, 'DELETE', `/api/admin/materials/${id}`).catch(() => {});
      setProgress(null);
      throw e;
    }
  });
  return (
    <Modal title={`Study material for ${player.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <div><label htmlFor="m-subj">Subject</label><input id="m-subj" list="m-subjects" maxLength={80} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Biology" required />
          <datalist id="m-subjects">{subjects.map((n) => <option key={n} value={n} />)}</datalist></div>
        <div><label htmlFor="m-unit">Unit (optional)</label><input id="m-unit" maxLength={80} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="e.g. Chapter 4: Cells" /></div>
        <div><label htmlFor="m-files">Files</label><input id="m-files" type="file" multiple accept={ACCEPT_FILES} onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          {files.length > 0 && <p className="small muted">{files.length} file{files.length === 1 ? '' : 's'}, {(files.reduce((n, f) => n + f.size, 0) / 1_000_000).toFixed(1)} MB{tooBig ? ` · ${tooBig.name} is over 30 MB` : ''}</p>}</div>
        <div><label htmlFor="m-note">Message (optional)</label><input id="m-note" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. For Friday's quiz" /></div>
        <p className="small muted">Photos of pages, PDFs, Word files, slides or notes: the same kinds {player.name} can upload. The files wait on the server until {player.name} next opens PokerMans, then go into their library under that subject{unit.trim() ? ` and unit` : ' (unit “Added for you” if you leave it blank)'} and questions are written the same way as their own uploads (by Claude when it's set up). The server deletes its copy as soon as it arrives.</p>
        {progress && busy && <p role="status" className="small">{progress}</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn primary" disabled={busy || !files.length || !subject.trim() || !!tooBig}>Send material</button><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button></div>
      </form>
    </Modal>
  );
}

// ---------------- one player ----------------
interface SaveData {
  subjects: Subject[]; units: Unit[]; questions: Question[]; attempts: Attempt[]; sessions: StudySession[];
  ledger: LedgerEntry[]; ownership: Ownership[]; packs: PackInstance[]; demoMode: boolean;
}

function PlayerDetail({ api, playerId, catalog }: { api: Api; playerId: string; catalog: Catalog }) {
  const [player, setPlayer] = useState<PlayerRow | null>(null);
  const [save, setSave] = useState<SaveData | null | 'none'>(null);
  const [grants, setGrants] = useState<GrantRow[]>([]);
  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);
  const [tab, setTab] = useState<'library' | 'cards' | 'activity'>('library');
  const [inspect, setInspect] = useState<CardDefinition | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await callJson<{ players: PlayerRow[] }>(api, 'GET', '/api/admin/players');
      setPlayer(list.players.find((p) => p.id === playerId) ?? null);
      setGrants((await callJson<{ grants: GrantRow[] }>(api, 'GET', `/api/admin/players/${playerId}/grants`)).grants);
      setMaterials((await callJson<{ drops: MaterialRow[] }>(api, 'GET', `/api/admin/players/${playerId}/materials`)).drops);
      const res = await call(api, 'GET', `/api/admin/players/${playerId}/save`);
      if (res.status === 404) { setSave('none'); return; }
      if (!res.ok) throw new Error(`Could not load the save (${res.status}).`);
      const b = JSON.parse(await gunzip(new Uint8Array(await res.arrayBuffer())));
      const st = b.stores ?? {};
      const settings = (st.settings ?? [])[0];
      setSave({
        subjects: st.subjects ?? [], units: st.units ?? [], questions: st.questions ?? [], attempts: st.attempts ?? [], sessions: st.sessions ?? [],
        ledger: st.ledger ?? [], ownership: st.ownership ?? [], packs: st.packs ?? [], demoMode: settings?.realPrizesSince ? !!settings.demoMode : false, // same one-time switch as repo.getSettings
      });
    } catch (e) { setErr((e as Error).message); }
  }, [api, playerId]);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="panel"><p className="form-error">{err}</p><a href={href('admin')}>Back to players</a></div>;
  if (!player) return <p role="status">Loading…</p>;
  const close = () => { setDialog(null); load(); };
  const data = save && save !== 'none' ? save : null;
  const bal = data ? balanceOf(data.ledger) : null;

  return (
    <div>
      <a className="small" href={href('admin')}>← Players</a>
      <div className="row gap" style={{ justifyContent: 'space-between' }}>
        <h1>{player.name}</h1>
        <div className="row gap-sm">
          <button className="btn primary" onClick={() => setDialog(<GiftDialog api={api} player={player} catalog={catalog} onClose={close} />)}>Gift</button>
          <button className="btn" onClick={() => setDialog(<MaterialDialog api={api} player={player} subjects={data ? data.subjects.filter((x) => !x.archived).map((x) => x.name) : []} onClose={close} />)}>Send study material</button>
          <button className="btn" onClick={() => setDialog(<RenameDialog api={api} player={player} onClose={close} />)}>Rename</button>
          <button className="btn" onClick={() => setDialog(<PinDialog api={api} player={player} onClose={close} />)}>Reset PIN</button>
        </div>
      </div>
      <p className="muted small">Player since {when(player.createdAt)} · last played {when(player.lastSeenAt)} · last saved {when(player.savedAt)}</p>
      {save === null && <p role="status">Loading their game…</p>}
      {save === 'none' && <div className="panel"><p>{player.name} hasn't played yet, so there's no saved game.</p></div>}
      {data && bal && (
        <>
          <div className="grid-3 admin-stats">
            <Stat label="RP to spend" value={bal.balance} sub={`${bal.totalEarned} earned, ${bal.totalSpent} spent`} />
            <Stat label="Different cards" value={data.ownership.filter((o) => o.quantity > 0 && o.mode === (data.demoMode ? 'demo' : 'production')).length} sub={data.demoMode ? 'DEMO collection' : 'collection'} />
            <Stat label="Questions answered" value={data.attempts.length} sub={`${pct(data.attempts.filter((a) => a.result === 'correct' || a.result === 'self_known').length, data.attempts.length)} correct`} />
            <Stat label="Study sessions" value={data.sessions.length} sub={`${data.sessions.filter((s) => s.status !== 'active').length} finished`} />
          </div>
          <div className="row gap-sm" role="tablist" style={{ margin: '12px 0' }}>
            {(['library', 'activity', 'cards'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={`btn ${tab === t ? 'primary' : ''}`} onClick={() => setTab(t)}>{t === 'library' ? 'Study library' : t === 'activity' ? 'Activity & RP' : 'Cards'}</button>)}
          </div>
          {tab === 'library' && <LibraryView data={data} />}
          {tab === 'activity' && <ActivityView data={data} />}
          {tab === 'cards' && <OwnedCards data={data} catalog={catalog} onOpen={setInspect} />}
        </>
      )}
      <section className="panel">
        <h2>Study material you sent</h2>
        {materials.length === 0 ? <p className="muted">None yet. Use “Send study material” to add pages to {player.name}'s library.</p> : (
          <ul className="plain-list">
            {materials.map((m) => (
              <li key={m.id} className="row gap">
                <span><strong>{m.subject}</strong>{m.unit && <> · {m.unit}</>} · {m.fileCount} file{m.fileCount === 1 ? '' : 's'}{m.note && <em> “{m.note}”</em>}</span>
                <span className="small muted">{when(m.createdAt)} · {m.appliedAt ? `arrived ${when(m.appliedAt)}` : m.readyAt ? `waiting for ${player.name} to open PokerMans` : 'upload not finished'}</span>
                {!m.appliedAt && <button className="btn ghost small" onClick={async () => { await callJson(api, 'DELETE', `/api/admin/materials/${m.id}`); load(); }}>Cancel</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>Gifts</h2>
        {grants.length === 0 ? <p className="muted">None yet.</p> : (
          <ul className="plain-list">
            {grants.map((g) => (
              <li key={g.id} className="row gap">
                <span>{g.kind === 'rp' ? `${g.amount} RP` : g.kind === 'card' ? `${g.amount} × ${catalog.cards.get(g.cardId ?? '')?.name ?? 'card'} (${g.cardId})` : `${g.amount} × ${packDefinitions.find((p) => p.packDefId === g.packDefId)?.label ?? g.packDefId}`}{g.note && <em> “{g.note}”</em>}</span>
                <span className="small muted">{when(g.createdAt)} · {g.appliedAt ? `received ${when(g.appliedAt)}` : g.availableAt && Date.parse(g.availableAt) > Date.now() ? `scheduled for ${when(g.availableAt)}` : 'waiting'}</span>
                {!g.appliedAt && <button className="btn ghost small" onClick={async () => { await callJson(api, 'DELETE', `/api/admin/grants/${g.id}`); load(); }}>Cancel</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {inspect && <CardInspect card={inspect} catalog={catalog} onClose={() => setInspect(null)} />}
      {dialog}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return <div className="panel panel-tight"><div className="small muted">{label}</div><div className="stat-num">{value}</div>{sub && <div className="small muted">{sub}</div>}</div>;
}

function RenameDialog({ api, player, onClose }: { api: Api; player: PlayerRow; onClose: () => void }) {
  const [name, setName] = useState(player.name);
  const { busy, err, run } = useSubmit(onClose);
  return (
    <Modal title={`Rename ${player.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); run(() => callJson(api, 'POST', `/api/admin/players/${player.id}/name`, { json: { name } })); }}>
        <div><label htmlFor="rn">First name</label><input id="rn" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required /></div>
        <p className="small muted">They'll sign in with the new name. Their PIN stays the same.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="row gap"><button className="btn primary" disabled={busy || !name.trim()}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function QuestionLine({ q, stats }: { q: Question; stats?: { n: number; ok: number } }) {
  return (
    <li className="q-line">
      <div><span className="chip">{q.mode}</span>{q.status && q.status !== 'approved' && <span className="chip warn">{q.status}</span>} {q.prompt}</div>
      <div className="small muted">Answer: {q.answer}{q.choices?.length ? ` · choices: ${q.choices.join(' / ')}` : ''}{stats ? ` · answered ${stats.n}×, ${pct(stats.ok, stats.n)} correct` : ' · not answered yet'}</div>
    </li>
  );
}

function LibraryView({ data }: { data: SaveData }) {
  const latest = useMemo(() => {
    const superseded = new Set(data.questions.map((q) => q.supersedes).filter(Boolean));
    return data.questions.filter((q) => !superseded.has(q.id) && q.status !== 'archived');
  }, [data]);
  const stats = useMemo(() => {
    const m = new Map<string, { n: number; ok: number }>();
    for (const a of data.attempts) { const s = m.get(a.questionId) ?? { n: 0, ok: 0 }; s.n++; if (a.result === 'correct' || a.result === 'self_known') s.ok++; m.set(a.questionId, s); }
    return m;
  }, [data]);
  if (!data.subjects.length) return <div className="panel"><p>No study material yet.</p></div>;
  return (
    <div>
      {data.subjects.map((s) => (
        <section key={s.id} className="panel">
          <h2>{s.name}{s.demo && <span className="chip demo"> sample</span>}{s.archived && <span className="chip"> archived</span>}</h2>
          {data.units.filter((u) => u.subjectId === s.id).map((u) => {
            const qs = latest.filter((q) => q.unitId === u.id);
            return (
              <details key={u.id} className="admin-unit">
                <summary><strong>{u.name}</strong> <span className="muted small">· {qs.length} question(s){u.examDate ? ` · exam ${u.examDate}` : ''}</span></summary>
                {qs.length ? <ul className="plain-list">{qs.map((q) => <QuestionLine key={q.id} q={q} stats={stats.get(q.id)} />)}</ul> : <p className="muted small">No questions in this unit.</p>}
              </details>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function ActivityView({ data }: { data: SaveData }) {
  const sessions = [...data.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 30);
  const ledger = [...data.ledger].sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 40);
  return (
    <div className="grid-2">
      <section className="panel">
        <h2>Recent study sessions</h2>
        {sessions.length === 0 ? <p className="muted">None yet.</p> : (
          <ul className="plain-list">
            {sessions.map((s) => {
              const at = data.attempts.filter((a) => a.sessionId === s.id);
              const ok = at.filter((a) => a.result === 'correct' || a.result === 'self_known').length;
              return <li key={s.id}><strong>{ACTIVITY_LABEL[s.activity] ?? s.activity}</strong> · {when(s.startedAt)} · {at.length} answered, {pct(ok, at.length)} correct <span className="small muted">({s.status})</span></li>;
            })}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>Research Points history</h2>
        {ledger.length === 0 ? <p className="muted">None yet.</p> : (
          <ul className="plain-list">
            {ledger.map((e) => <li key={e.id} className="row gap" style={{ justifyContent: 'space-between' }}><span>{e.label}</span><span className={e.delta < 0 ? 'neg' : 'pos'}>{e.delta > 0 ? '+' : ''}{e.delta}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}

function OwnedCards({ data, catalog, onOpen }: { data: SaveData; catalog: Catalog; onOpen: (c: CardDefinition) => void }) {
  const mode = data.demoMode ? 'demo' : 'production';
  const owned = data.ownership.filter((o) => o.mode === mode && o.quantity > 0);
  const unopened = data.packs.filter((p) => p.status !== 'opened').length;
  return (
    <section className="panel">
      <p className="muted small">{owned.length} different card(s){data.demoMode ? ' in the DEMO collection' : ''}. {unopened} unopened pack(s).</p>
      <ul className="admin-card-grid">
        {owned.map((o) => { const c = catalog.cards.get(o.cardId); return c ? <li key={o.id}><button className="card-button" onClick={() => onOpen(c)} aria-label={`Inspect ${c.name}`}><CardFront card={c} catalog={catalog} /></button><p className="small">{c.name}{o.quantity > 1 ? ` × ${o.quantity}` : ''}</p></li> : null; })}
      </ul>
    </section>
  );
}

// ---------------- catalog ----------------
function CatalogView({ catalog }: { catalog: Catalog }) {
  const [setId, setSetId] = useState<string>('all');
  const [view, setView] = useState<'cards' | 'creatures'>('cards');
  const [inspect, setInspect] = useState<CardDefinition | null>(null);
  const cards = [...catalog.cards.values()].filter((c) => setId === 'all' || c.setId === setId).sort((a, b) => a.setId.localeCompare(b.setId) || a.collectorNumber - b.collectorNumber);
  const creatures = [...catalog.creatures.values()].sort((a, b) => a.creatureId.localeCompare(b.creatureId));
  return (
    <div>
      <h1>Cards & creatures</h1>
      <p className="muted">Everything in the game, whether or not anyone owns it. Cards are "planned" until their art is approved; until then players collect them as DEMO cards.</p>
      <div className="row gap" style={{ marginBottom: 12 }}>
        <button className={`btn ${view === 'cards' ? 'primary' : ''}`} onClick={() => setView('cards')}>Cards ({catalog.cards.size})</button>
        <button className={`btn ${view === 'creatures' ? 'primary' : ''}`} onClick={() => setView('creatures')}>Creatures ({catalog.creatures.size})</button>
        {view === 'cards' && <select aria-label="Set" value={setId} onChange={(e) => setSetId(e.target.value)} style={{ width: 'auto' }}><option value="all">All sets</option>{[...catalog.sets.values()].map((s) => <option key={s.setId} value={s.setId}>{s.title}</option>)}</select>}
      </div>
      {view === 'cards' ? (
        <ul className="admin-card-grid">
          {cards.map((c) => <li key={c.cardId}><button className="card-button" onClick={() => setInspect(c)} aria-label={`Inspect ${c.name}`}><CardFront card={c} catalog={catalog} /></button><p className="small">{c.cardId} · {c.rarity} · {c.availability}</p></li>)}
        </ul>
      ) : (
        <div className="table-wrap panel panel-tight">
          <table className="data-table">
            <thead><tr><th>ID</th><th>Name</th><th>Type</th><th>Species</th><th>Power</th><th>Cards</th></tr></thead>
            <tbody>
              {creatures.map((cr) => <tr key={cr.creatureId}><td className="small">{cr.creatureId}</td><td><strong>{cr.name}</strong></td><td>{cr.typeId}</td><td>{cr.species ?? '—'}</td><td className="small">{cr.power ?? '—'}</td><td>{[...catalog.cards.values()].filter((c) => c.creatureId === cr.creatureId).length}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
      {inspect && <CardInspect card={inspect} catalog={catalog} onClose={() => setInspect(null)} />}
    </div>
  );
}


// ---------------- AI reading ----------------
interface AiInfo { configured: boolean; model: string; capCents: number; spentCents: number; pagesThisMonth: number; pagesPerPlayerPerDay: number }

interface InboxItem {
  id: string; kind: 'feedback' | 'report'; message: string; createdAt: string; doneAt: string | null; playerName: string | null;
  context: null | { why?: string; unit?: string; question?: { mode: string; prompt: string; answer: string; choices?: string[]; origin: string }; replacement?: { prompt: string; answer: string; problems: string[] } };
}

/** Feedback from players, and reported questions Claude couldn't fix. */
function Inbox({ api }: { api: Api }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const load = useCallback(async () => {
    try { setItems((await callJson<{ items: InboxItem[] }>(api, 'GET', '/api/admin/inbox')).items); setErr(null); }
    catch (e) { setErr((e as Error).message); }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  const mark = async (id: string, done: boolean) => { await callJson(api, 'POST', `/api/admin/inbox/${encodeURIComponent(id)}`, { json: { done } }); load(); };
  const remove = async (id: string) => { await callJson(api, 'DELETE', `/api/admin/inbox/${encodeURIComponent(id)}`); load(); };
  if (!items) return <div className="panel">{err ? <p className="notice danger">{err}</p> : <p role="status">Loading…</p>}</div>;
  const open = items.filter((i) => !i.doneAt);
  const done = items.filter((i) => i.doneAt);
  const card = (i: InboxItem) => (
    <li key={i.id} className={`panel stack inbox-item ${i.doneAt ? 'is-done' : ''}`}>
      <div className="row spread small"><span><span className={`chip ${i.kind === 'report' ? 'warn' : ''}`}>{i.kind === 'report' ? 'Reported question' : 'Feedback'}</span> from <strong>{i.playerName ?? 'a deleted player'}</strong></span><span className="muted">{new Date(i.createdAt).toLocaleString()}</span></div>
      {i.kind === 'feedback' ? <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{i.message}</p> : (
        <>
          <p style={{ margin: 0 }}><strong>Reason:</strong> {i.message}{i.context?.unit ? <span className="muted"> · {i.context.unit}</span> : null}</p>
          {i.context?.question && <div className="small"><div><strong>Question</strong> ({i.context.question.mode}, by {i.context.question.origin}): {i.context.question.prompt}</div><div><strong>Answer:</strong> {i.context.question.answer}</div>{i.context.question.choices?.length ? <div><strong>Choices:</strong> {i.context.question.choices.join(' · ')}</div> : null}</div>}
          {i.context?.why && <p className="small muted" style={{ margin: 0 }}>Why it came to you: {i.context.why}</p>}
          {i.context?.replacement && <div className="small"><strong>Claude's rewrite (held back):</strong> {i.context.replacement.prompt} → {i.context.replacement.answer}<div className="muted">{i.context.replacement.problems.join('; ')}</div></div>}
          <p className="small muted" style={{ margin: 0 }}>It's out of the player's practice and waiting in their Review drafts, where they (or you, signed in as them) can fix or discard it.</p>
        </>
      )}
      <div className="row gap">
        {i.doneAt ? <button className="btn" onClick={() => mark(i.id, false)}>Mark not done</button> : <button className="btn primary" onClick={() => mark(i.id, true)}>Mark done</button>}
        <button className="btn ghost" onClick={() => remove(i.id)}>Delete</button>
      </div>
    </li>
  );
  return (
    <div className="stack">
      <section className="panel">
        <h1>Inbox</h1>
        <p className="muted">Ideas players sent with the Feedback button, and reported questions Claude couldn't fix (or whose rewrite failed a check). Questions Claude fixed or removed don't come here.</p>
        {err && <p className="notice danger">{err}</p>}
        {!open.length && <p>Nothing new.</p>}
      </section>
      <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>{open.map(card)}</ul>
      {done.length > 0 && <button className="btn ghost" onClick={() => setShowDone((v) => !v)}>{showDone ? 'Hide' : 'Show'} {done.length} done</button>}
      {showDone && <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>{done.map(card)}</ul>}
    </div>
  );
}

function AiSettings({ api }: { api: Api }) {
  const [info, setInfo] = useState<AiInfo | null>(null);
  const [cap, setCap] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const i = await callJson<AiInfo>(api, 'GET', '/api/admin/ai'); setInfo(i); setCap((i.capCents / 100).toFixed(2)); }
    catch (e) { setErr((e as Error).message); }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!info) return <div className="panel">{err ? <p className="notice danger">{err}</p> : <p role="status">Loading…</p>}</div>;
  const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;
  const pct = info.capCents ? Math.min(100, Math.round((info.spentCents / info.capCents) * 100)) : 100;
  return (
    <div className="stack">
      <section className="panel stack">
        <h1>AI reading</h1>
        <p>Players can read their page photos with Claude (Anthropic's AI). It handles handwriting and messy photos much better than the free on-device reader. Each page photo is sent to Anthropic, only after the player agrees, and costs a few cents on your Anthropic account.</p>
        <p><strong>Status:</strong> {info.configured ? <span className="chip ok">Set up</span> : <span className="chip warn">No API key yet</span>} · model <code>{info.model}</code></p>
        {!info.configured && <p className="notice small">To switch it on, create an API key at console.anthropic.com (with billing set up there), then save it on the server with <code>npx wrangler secret put ANTHROPIC_API_KEY</code>. Until then, players only see the free on-device reader.</p>}
      </section>
      <section className="panel stack">
        <h2>This month</h2>
        <p><span className="stat-num">{dollars(info.spentCents)}</span> of {dollars(info.capCents)} used · {info.pagesThisMonth} page(s) read</p>
        <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Share of monthly limit used"><span style={{ width: `${pct}%` }} /></div>
        <p className="small muted">Costs are worked out from Anthropic's list prices and the size of each request, so they're close to, but not exactly, what Anthropic bills. Anthropic's console shows the exact amount. Each player can use Claude up to {info.pagesPerPlayerPerDay} times a day (one page read, or one batch of up to 4 pages turned into questions).</p>
        <form className="row gap" onSubmit={async (e) => {
          e.preventDefault(); setErr(null); setMsg(null);
          try { await callJson(api, 'POST', '/api/admin/ai', { json: { capCents: Math.round(Number(cap) * 100) } }); setMsg('Monthly limit saved.'); load(); }
          catch (e2) { setErr((e2 as Error).message); }
        }}>
          <label htmlFor="ai-cap">Monthly limit (US $)</label>
          <input id="ai-cap" className="input" style={{ width: '8em' }} inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value.replace(/[^0-9.]/g, ''))} />
          <button className="btn primary">Save limit</button>
        </form>
        <p className="small muted">When the limit is reached, Claude reading stops until the 1st of next month (UTC); the free on-device reader keeps working. Set it to 0 to switch Claude reading off. The last page read before the limit can take it slightly over.</p>
        {msg && <p role="status" className="notice small">{msg}</p>}
        {err && <p className="notice danger small" role="alert">{err}</p>}
      </section>
    </div>
  );
}

type PriceGroup = keyof ShopPrices;
type PriceDraft = Record<PriceGroup, Record<string, string>>;

/** Shop prices: booster packs, single cards and trade-in values. A blank box means the default price. */
function PriceSettings({ api, catalog }: { api: Api; catalog: Catalog }) {
  const [draft, setDraft] = useState<PriceDraft | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toDraft = (p: ShopPrices): PriceDraft => ({
    packs: Object.fromEntries(Object.entries(p.packs).map(([k, v]) => [k, String(v)])),
    cards: Object.fromEntries(Object.entries(p.cards).map(([k, v]) => [k, String(v)])),
    exchange: Object.fromEntries(Object.entries(p.exchange).map(([k, v]) => [k, String(v)])),
  });
  const load = useCallback(async () => {
    try { setDraft(toDraft(cleanPrices((await callJson<{ prices: unknown }>(api, 'GET', '/api/admin/prices')).prices))); }
    catch (e) { setErr((e as Error).message); }
  }, [api]);
  useEffect(() => { load(); }, [load]);
  if (!draft) return <div className="panel">{err ? <p className="notice danger">{err}</p> : <p role="status">Loading…</p>}</div>;

  const formats = Object.keys(registries.formats);
  const groups: { group: PriceGroup; title: string; blurb: string; rows: { key: string; label: string; sub?: string; def: number }[] }[] = [
    { group: 'packs', title: 'Booster packs', blurb: 'What each booster costs in the Shop.',
      rows: packDefinitions.filter((p) => p.releaseState === 'released').map((p) => ({ key: p.packDefId, label: p.label, def: p.cost,
        sub: packOnSale(catalog, p, 'production') ? undefined : 'Not on sale yet' })) },
    { group: 'cards', title: 'Pick a specific card', blurb: 'The price of buying one exact card, by card type. Questionably Legendary cards have their own price.',
      rows: [...formats.map((f) => ({ key: f, label: formatInfo(f).label, def: defaultDirectPrice(f) })),
        { key: LEGENDARY_PRICE_KEY, label: 'Questionably Legendary', sub: 'Any card style; overrides the price above', def: defaultDirectPrice(LEGENDARY_PRICE_KEY) }] },
    { group: 'exchange', title: 'Trading in spare cards', blurb: 'What a player gets for trading in one duplicate card from the Binder.',
      rows: [...formats.map((f) => ({ key: f, label: formatInfo(f).label, def: defaultExchangeValue(f) })),
        { key: LEGENDARY_PRICE_KEY, label: 'Questionably Legendary', sub: 'Any card style; overrides the value above', def: defaultExchangeValue(LEGENDARY_PRICE_KEY) }] },
  ];
  const set = (g: PriceGroup, k: string, v: string) => { setMsg(null); setDraft({ ...draft, [g]: { ...draft[g], [k]: v.replace(/[^0-9]/g, '').slice(0, 4) } }); };

  const save = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setMsg(null);
    const prices: ShopPrices = { packs: {}, cards: {}, exchange: {} };
    for (const { group, rows } of groups) for (const r of rows) {
      const v = draft[group][r.key]?.trim();
      if (!v) continue; // blank = default
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > MAX_PRICE) { setErr(`${r.label}: choose a whole number from 0 to ${MAX_PRICE}.`); return; }
      if (n !== r.def) prices[group][r.key] = n;
    }
    setSaving(true);
    try { const res = await callJson<{ prices: unknown }>(api, 'POST', '/api/admin/prices', { json: { prices } }); setDraft(toDraft(cleanPrices(res.prices))); setMsg('Prices saved. Players see them the next time they open the Shop or Binder.'); }
    catch (e2) { setErr((e2 as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <form className="stack" onSubmit={save}>
      <section className="panel stack">
        <h1>Shop prices</h1>
        <p>Prices are in Research Points (RP). Leave a box empty to use the default price. Changes apply to every player and never change what anyone already bought.</p>
      </section>
      {groups.map(({ group, title, blurb, rows }) => (
        <section key={group} className="panel stack">
          <h2>{title}</h2>
          <p className="small muted">{blurb}</p>
          <table className="data">
            <thead><tr><th>Item</th><th>Default</th><th>Price (RP)</th></tr></thead>
            <tbody>{rows.map((r) => {
              const id = `price-${group}-${r.key}`;
              return (
                <tr key={r.key}>
                  <td><label htmlFor={id}>{r.label}</label>{r.sub && <span className="small muted"> · {r.sub}</span>}</td>
                  <td>{r.def}</td>
                  <td><input id={id} className="input" style={{ width: '6em' }} inputMode="numeric" placeholder={String(r.def)} value={draft[group][r.key] ?? ''} onChange={(e) => set(group, r.key, e.target.value)} /></td>
                </tr>
              );
            })}</tbody>
          </table>
        </section>
      ))}
      <div className="row gap">
        <button className="btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save prices'}</button>
        <button type="button" className="btn" disabled={saving} onClick={() => { setMsg(null); setDraft({ packs: {}, cards: {}, exchange: {} }); }}>Clear all (back to defaults)</button>
      </div>
      {msg && <p role="status" className="notice small">{msg}</p>}
      {err && <p className="notice danger small" role="alert">{err}</p>}
    </form>
  );
}
