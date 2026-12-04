import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../app/store';
import { Back } from '../../components/ui';
import { useArtPreviews } from '../../components/art';
import { CardFront } from '../../components/cards/CardFront';
import { CardBack } from '../../components/cards/CardBack';
import { PackWrapper } from '../../components/cards/PackWrapper';
import { Portrait, HUMANS } from '../../components/Host';
import { isArtApproved } from '../../domain/catalog/registries';
import { checkFit, matchFile, NON_GAME_ROLES, sniffImage, type FitReport, type ImageInfo } from '../../domain/catalog/artIntake';
import type { AssetRow, Catalog } from '../../domain/catalog/types';

interface Staged { key: string; file: File; bytes: Uint8Array; info: ImageInfo | null; assetId: string; how: string; result?: string }

function assetLabel(catalog: Catalog, a: AssetRow): string {
  if (a.card_id) return `${a.card_id} · ${catalog.cards.get(a.card_id)?.name ?? ''} card art`;
  if (a.role === 'portrait') return `${HUMANS.find((h) => h.portraitAssetId === a.asset_id)?.name ?? a.asset_id} portrait`;
  const c = a.creature_id ? catalog.creatures.get(a.creature_id)?.name : '';
  return `${a.asset_id}${c ? ` · ${c}` : ''} · ${a.role.replace('_', ' ')}`;
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Shows the staged file in the real component it will appear in. */
function LivePreview({ catalog, asset }: { catalog: Catalog; asset: AssetRow }) {
  if (asset.role === 'card_art' && asset.card_id && catalog.cards.get(asset.card_id)) return <div className="art-thumb"><CardFront card={catalog.cards.get(asset.card_id)!} catalog={catalog} /></div>;
  if (asset.role === 'card_back') return <div className="art-thumb"><CardBack catalog={catalog} /></div>;
  if (asset.role === 'pack_art') return <div className="art-thumb" style={{ transform: 'scale(0.55)', transformOrigin: 'top left', width: 100, height: 150 }}><PackWrapper catalog={catalog} assetId={asset.asset_id} label="Preview" count={3} /></div>;
  const human = HUMANS.find((h) => h.portraitAssetId === asset.asset_id);
  if (human) return <Portrait humanId={human.humanId} size={80} />;
  return null;
}

/**
 * Art Studio: drop finished images, see them on real cards immediately (preview,
 * this tab only), then install them into the project when running on the dev server.
 */
export function ArtStudio() {
  const { catalog, toast } = useApp();
  const { previews, setPreview, clearPreview } = useArtPreviews();
  const [staged, setStaged] = useState<Staged[]>([]);
  const [canInstall, setCanInstall] = useState<boolean | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'missing' | 'approved' | 'all'>('missing');
  const [role, setRole] = useState('all');

  useEffect(() => {
    if (!import.meta.env.DEV) { setCanInstall(false); return; }
    fetch('/__art/ping').then((r) => setCanInstall(r.ok)).catch(() => setCanInstall(false));
  }, []);

  const assets = useMemo(() => [...catalog.assets.values()].filter((a) => !NON_GAME_ROLES.has(a.role)), [catalog]);
  const names = useMemo(() => ({
    creatures: Object.fromEntries([...catalog.creatures.values()].map((c) => [c.creatureId, c.name])),
    humans: Object.fromEntries(HUMANS.map((h) => [h.humanId, h.name])),
  }), [catalog]);
  const roles = [...new Set(assets.map((a) => a.role))];

  const addFiles = async (files: FileList | File[]) => {
    const next: Staged[] = [];
    for (const file of [...files]) {
      if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)) continue;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const m = matchFile(file.name, assets, names);
      const assetId = m.kind === 'match' ? m.assetId : '';
      const how = m.kind === 'match' ? `Matched by ${m.how}` : m.kind === 'ambiguous' ? `Unclear: ${m.how}` : 'Not recognised from the filename: pick the slot';
      const s: Staged = { key: `${file.name}-${file.size}-${Math.random()}`, file, bytes, info: sniffImage(bytes), assetId, how };
      if (assetId) setPreview(assetId, file, file.name);
      next.push(s);
    }
    setStaged((cur) => [...cur, ...next]);
  };

  const choose = (s: Staged, assetId: string) => {
    if (s.assetId && s.assetId !== assetId) clearPreview(s.assetId);
    if (assetId) setPreview(assetId, s.file, s.file.name);
    setStaged((cur) => cur.map((x) => (x.key === s.key ? { ...x, assetId, how: 'Chosen by you', result: undefined } : x)));
  };

  const fitOf = (s: Staged): FitReport | null => {
    const a = s.assetId ? catalog.assets.get(s.assetId) : undefined;
    return a ? checkFit(a, s.info, s.bytes.length) : null;
  };
  const ready = staged.filter((s) => s.assetId && fitOf(s)?.ok);
  const dupes = new Set(staged.map((s) => s.assetId).filter((id, i, arr) => id && arr.indexOf(id) !== i));

  const installAll = async () => {
    setBusy(true);
    try {
      const items = ready.filter((s) => !dupes.has(s.assetId)).map((s) => ({ assetId: s.assetId, data: base64(s.bytes) }));
      const res = await fetch('/__art/install-batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });
      const out = (await res.json()) as { results?: { assetId: string; ok: boolean; errors: string[] }[]; error?: string };
      if (!res.ok || !out.results) throw new Error(out.error ?? 'Install failed');
      const okCount = out.results.filter((r) => r.ok).length;
      toast(`${okCount} image(s) installed. The page will refresh with the new art.`);
      setStaged((cur) => cur.map((s) => {
        const r = out.results!.find((x) => x.assetId === s.assetId);
        return r ? { ...s, result: r.ok ? 'Installed ✓' : `Not installed: ${r.errors.join(' ')}` } : s;
      }));
    } catch (e) {
      toast(String((e as Error).message));
    } finally { setBusy(false); }
  };

  const shown = assets.filter((a) => (role === 'all' || a.role === role) && (filter === 'all' || (filter === 'approved') === isArtApproved(a.status)));

  return (
    <div>
      <Back to="content" label="Catalog content" />
      <h1>Art Studio</h1>
      <p className="small muted">Drop finished artwork here to see it on the real cards straight away. Previews are only in this tab until installed. Name files after their slot (e.g. <code>FM-001.png</code>, <code>PM-C0003-MASTER.png</code>, <code>Ash Ketchup portrait.png</code>, <code>card back.png</code>) and they match automatically.</p>

      <section className="panel stack">
        <label
          className={`dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles(e.dataTransfer.files); }}
        >
          <strong>Drop images here</strong> or <u>choose files</u>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" multiple className="sr-only" onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} />
        </label>

        {staged.length > 0 && (
          <>
            <ul className="art-grid plain" style={{ listStyle: 'none', padding: 0 }}>
              {staged.map((s) => {
                const a = s.assetId ? catalog.assets.get(s.assetId) : undefined;
                const fit = fitOf(s);
                return (
                  <li key={s.key} className="panel art-item">
                    {a ? <LivePreview catalog={catalog} asset={a} /> : null}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <p className="small" style={{ wordBreak: 'break-all', margin: 0 }}><strong>{s.file.name}</strong></p>
                      <p className="small muted" style={{ margin: '2px 0' }}>{s.info ? `${s.info.format.toUpperCase()}${s.info.width ? ` · ${s.info.width}×${s.info.height}` : ''}` : 'Not an image'} · {s.how}</p>
                      <select aria-label={`Slot for ${s.file.name}`} value={s.assetId} onChange={(e) => choose(s, e.target.value)} style={{ maxWidth: '100%' }}>
                        <option value="">Choose a slot…</option>
                        {roles.map((r) => (
                          <optgroup key={r} label={r.replace('_', ' ')}>
                            {assets.filter((x) => x.role === r).map((x) => <option key={x.asset_id} value={x.asset_id}>{assetLabel(catalog, x)}{isArtApproved(x.status) ? ' (has art)' : ''}</option>)}
                          </optgroup>
                        ))}
                      </select>
                      {fit?.errors.map((e, i) => <p key={i} className="small" style={{ color: 'var(--bad)' }}>✗ {e}</p>)}
                      {fit?.warnings.map((w, i) => <p key={i} className="small" style={{ color: 'var(--warn)' }}>! {w}</p>)}
                      {dupes.has(s.assetId) && <p className="small" style={{ color: 'var(--bad)' }}>Two files are aimed at this slot; keep one.</p>}
                      {s.result && <p className="small"><strong>{s.result}</strong></p>}
                      {a && !previews.has(a.asset_id) && !s.result && <button className="link-btn small" onClick={() => setPreview(a.asset_id, s.file, s.file.name)}>Preview again</button>}
                      <button className="link-btn small" onClick={() => { if (s.assetId) clearPreview(s.assetId); setStaged((cur) => cur.filter((x) => x.key !== s.key)); }}>Remove</button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="row gap">
              {canInstall ? (
                <button className="btn primary" disabled={busy || !ready.length} onClick={installAll}>Install {ready.filter((s) => !dupes.has(s.assetId)).length} ready image(s) into the game</button>
              ) : (
                <p className="notice info small">Installing works on the computer running the game's development server. Here you can still preview. To install, put the files in the Art Inbox folder and ask Claude, or run <code>npm run art -- ingest &lt;folder&gt; --apply</code>.</p>
              )}
              <button className="btn" onClick={() => { clearPreview(); setStaged([]); }}>Clear all</button>
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Slots</h2>
        <div className="row gap" style={{ flexWrap: 'wrap' }}>
          <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="missing">Waiting for art</option><option value="approved">Has art</option><option value="all">All</option>
          </select>
          <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="all">All roles</option>{roles.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <span className="small muted">{shown.length} slot(s)</span>
        </div>
        <table className="data">
          <thead><tr><th>Name it</th><th>What</th><th>Shape</th><th>Status</th></tr></thead>
          <tbody>
            {shown.slice(0, 200).map((a) => (
              <tr key={a.asset_id}>
                <td><code>{a.card_id || a.asset_id}</code></td>
                <td className="small">{assetLabel(catalog, a)}{a.notes ? <div className="muted">{a.notes}</div> : null}</td>
                <td className="small">{a.aspect}{a.target_width ? ` · ${a.target_width}×${a.target_height}` : ''}</td>
                <td className="small">{a.status}{previews.has(a.asset_id) ? ' · previewing' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
