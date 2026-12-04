import { useState } from 'react';
import { useApp, useData } from '../../app/store';
import { validateBundle, diffBundle, type CatalogDiff } from '../../domain/catalog/loader';
import { isArtApproved } from '../../domain/catalog/registries';
import type { CatalogBundle, ValidationIssue } from '../../domain/catalog/types';
import { Back, Confirm } from '../../components/ui';

/** Data-only catalog expansion import with validation and diff preview. */
export function ContentPage() {
  const { db, catalog, catalogRejected, reloadCatalog, toast } = useApp();
  const userBundles = useData(async (d) => (await d.getAll('catalogExt')) as CatalogBundle[]);
  const [pending, setPending] = useState<{ bundle: CatalogBundle; issues: ValidationIssue[]; diff: CatalogDiff } | null>(null);
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const assets = [...catalog.assets.values()];
  const byRole = new Map<string, { total: number; approved: number }>();
  for (const a of assets) { const x = byRole.get(a.role) ?? { total: 0, approved: 0 }; byRole.set(a.role, { total: x.total + 1, approved: x.approved + (isArtApproved(a.status) ? 1 : 0) }); }
  const cardsMissingArt = [...catalog.cards.values()].filter((c) => !c.artAssetId || !isArtApproved(catalog.assets.get(c.artAssetId)?.status)).length;

  return (
    <div>
      <Back to="settings" label="Settings" />
      <h1>Catalog content</h1>
      <section className="panel">
        <h2>Loaded</h2>
        <p>{catalog.creatures.size} creatures · {catalog.sets.size} set(s) · {catalog.cards.size} cards · {catalog.assets.size} asset rows</p>
        <p className="small muted">Bundles: {catalog.bundles.join(', ')}</p>
        {catalogRejected.length > 0 && <div className="notice danger"><strong>Rejected bundles</strong><ul className="small">{catalogRejected.map((r) => <li key={r.bundleId}>{r.bundleId}: {r.issues.filter((i) => i.level === 'error').slice(0, 3).map((i) => `${i.where}: ${i.message}`).join('; ')}</li>)}</ul></div>}
      </section>
      <section className="panel">
        <h2>Art report</h2>
        <p className="small">Only manifest rows with status “approved” or “final” are shown in the game; everything else shows a labelled placeholder. {cardsMissingArt} of {catalog.cards.size} cards are waiting for art.</p>
        <p><a className="btn primary" href="#/art">Open Art Studio</a> <span className="small muted">Preview and install artwork.</span></p>
        <table className="data"><thead><tr><th>Role</th><th>Approved</th><th>Total</th></tr></thead><tbody>{[...byRole].map(([r, v]) => <tr key={r}><td>{r}</td><td>{v.approved}</td><td>{v.total}</td></tr>)}</tbody></table>
      </section>
      <section className="panel stack">
        <h2>Import an expansion bundle</h2>
        <p className="small">A JSON file with <code>bundleId</code>, <code>schemaVersion</code> and any of <code>creatures</code>, <code>sets</code>, <code>cards</code>, <code>assets</code>. Existing IDs can never be overwritten. Nothing is saved until you confirm.</p>
        <input type="file" accept=".json,application/json" aria-label="Choose bundle file" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          setParseErr(null);
          try {
            const bundle = JSON.parse(await f.text()) as CatalogBundle;
            setPending({ bundle, issues: validateBundle(bundle, catalog), diff: diffBundle(catalog, bundle) });
          } catch { setParseErr('Not valid JSON.'); }
        }} />
        {parseErr && <p className="notice danger">{parseErr}</p>}
        {userBundles && userBundles.length > 0 && (
          <div><h3>Imported here</h3><ul className="plain">{userBundles.map((b) => <li key={b.bundleId}>{b.bundleId} <button className="link-btn small" onClick={() => setRemoving(b.bundleId)}>remove</button></li>)}</ul></div>
        )}
      </section>
      {pending && (
        <Confirm title={`Import “${pending.bundle.bundleId}”?`} confirmLabel="Import" onClose={() => setPending(null)} onConfirm={async () => {
          if (pending.issues.some((i) => i.level === 'error')) throw new Error('Fix the errors first; nothing was imported.');
          await db.put('catalogExt', pending.bundle);
          await reloadCatalog();
          toast('Expansion imported');
        }}>
          <p>Adds {pending.diff.addCreatures.length} creature(s), {pending.diff.addSets.length} set(s), {pending.diff.addCards.length} card(s), {pending.diff.addAssets.length} asset row(s).</p>
          {pending.diff.conflicts.length > 0 && <p className="notice danger small">Conflicts with existing IDs: {pending.diff.conflicts.join(', ')}</p>}
          {pending.issues.length > 0 && <ul className="small">{pending.issues.map((i, k) => <li key={k} style={{ color: i.level === 'error' ? 'var(--bad)' : 'var(--warn)' }}>{i.level}: {i.where}: {i.message}</li>)}</ul>}
        </Confirm>
      )}
      {removing && (
        <Confirm title="Remove this bundle?" onClose={() => setRemoving(null)} confirmLabel="Remove" onConfirm={async () => { await db.delete('catalogExt', removing); await reloadCatalog(); toast('Bundle removed. Owned card records are kept.'); }}>
          <p>Its cards will disappear from the catalog view. Your ownership records stay saved, so re-importing restores them.</p>
        </Confirm>
      )}
    </div>
  );
}
