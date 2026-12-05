import { useState } from 'react';
import { useApp } from '../../app/store';
import { href } from '../../app/router';
import { exportBackup, planRestore, applyRestore, type RestorePlan } from '../../adapters/storage/backup';
import * as repo from '../../adapters/storage/repo';
import { STORE_NAMES, DB_NAME } from '../../adapters/storage/db';
import { PROVIDER_LISTINGS } from '../../adapters/ai/registry';
import { Confirm } from '../../components/ui';

export function SettingsPage() {
  const { db, settings, updateSettings, refresh, toast, account } = useApp();
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const [confirmDemo, setConfirmDemo] = useState(false);
  const [includeFiles, setIncludeFiles] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const Toggle = ({ k, label, hint }: { k: 'soundOn' | 'highContrast' | 'plainStudy' | 'hideRewards' | 'hostChatter' | 'demoMode'; label: string; hint?: string }) => (
    <div><label className="row gap" style={{ fontWeight: 500 }}><input type="checkbox" checked={settings[k]} onChange={(e) => updateSettings({ [k]: e.target.checked })} /> {label}</label>{hint && <p className="muted small" style={{ margin: '0 0 8px 26px' }}>{hint}</p>}</div>
  );

  async function download() {
    setBusy('Preparing backup…');
    try {
      const b = await exportBackup(db, { includeSourceFiles: includeFiles });
      const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pokermans-${new Date().toISOString().slice(0, 10)}.pokermans-backup.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Backup downloaded');
    } finally { setBusy(null); }
  }

  return (
    <div>
      <h1>Settings</h1>
      <section className="panel">
        <h2>Accessibility &amp; display</h2>
        <div><label htmlFor="rm">Motion</label>
          <select id="rm" value={settings.reducedMotion} onChange={(e) => updateSettings({ reducedMotion: e.target.value as typeof settings.reducedMotion })} style={{ maxWidth: 320 }}>
            <option value="system">Follow device setting</option><option value="on">Reduce motion</option><option value="off">Allow animations</option>
          </select></div>
        <div style={{ marginTop: 10 }}><label htmlFor="ts">Text size: {Math.round(settings.textScale * 100)}%</label>
          <input id="ts" type="range" min={0.85} max={1.6} step={0.05} value={settings.textScale} onChange={(e) => updateSettings({ textScale: Number(e.target.value) })} style={{ width: '100%', maxWidth: 320 }} /></div>
        <Toggle k="highContrast" label="High contrast" />
        <Toggle k="plainStudy" label="Plain study mode" hint="Hides hosts and jokes during study." />
        <Toggle k="hostChatter" label="Show host characters and dialogue" />
      </section>
      <section className="panel">
        <h2>Sound</h2>
        <Toggle k="soundOn" label="Sound effects" hint="Off by default. Just a few short tones." />
        {settings.soundOn && <div><label htmlFor="vol">Volume</label><input id="vol" type="range" min={0} max={1} step={0.1} value={settings.volume} onChange={(e) => updateSettings({ volume: Number(e.target.value) })} style={{ maxWidth: 320, width: '100%' }} /></div>}
      </section>
      <section className="panel">
        <h2>Rewards &amp; collection</h2>
        <Toggle k="hideRewards" label="Hide points while studying" hint="Points are still earned and saved." />
        <Toggle k="demoMode" label="Demo cards" hint="Lets you also collect cards still waiting for their art, into a separate, clearly labelled demo inventory. Real cards (finished art) are collected with it off. Turning it off hides demo cards but doesn't delete them." />
        <p className="small muted">Reminders and notifications: none. The app never contacts you.</p>
      </section>
      <section className="panel">
        <h2>AI provider &amp; privacy</h2>
        <ul className="plain small">{PROVIDER_LISTINGS.map((p) => <li key={p.id}><strong>{p.label}</strong>: {p.implemented ? 'available' : 'not configured'}. {p.note}</li>)}</ul>
        {account
          ? <p className="small">Your game, including your school material, is saved to your PokerMans account on the PokerMans server, so you can carry on from any device. Only you and the person who runs PokerMans can see it. Nothing is sent to an AI service unless you choose “Claude AI” to read page photos or make study material: then only those photos, or the text of those pages and the unit name, are sent to Anthropic, after you agree. You can withdraw that below.</p>
          : <p className="small">Your material stays in this browser. No provider that sends data off-device is set up, so nothing can be sent. When one is added, the app will ask for your consent first, show what it sends and let you withdraw consent here.</p>}
        {Object.keys(settings.aiConsent).length > 0 && <button className="btn" onClick={() => updateSettings({ aiConsent: {} })}>Withdraw all AI consent</button>}
      </section>
      <section className="panel stack">
        <h2>Backup &amp; restore</h2>
        <p className="small">{account
          ? 'Your game is saved online, but a file of your own is still handy. Export one now and then.'
          : "Data saved in a browser isn't a backup: clearing site data or losing the device deletes it. Export a file now and then."}</p>
        <label className="row gap" style={{ fontWeight: 500 }}><input type="checkbox" checked={includeFiles} onChange={(e) => setIncludeFiles(e.target.checked)} /> Include original photos and PDFs (bigger file)</label>
        <p className="notice small">The backup contains your school material and study history. Keep it somewhere private.</p>
        <div className="row gap">
          <button className="btn primary" onClick={download} disabled={!!busy}>Download backup</button>
          <label className="btn" style={{ margin: 0, fontWeight: 400 }}>Restore from file…<input type="file" accept=".json,application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            try { setPlan(planRestore(JSON.parse(await f.text()))); } catch { setPlan({ ok: false, errors: ['That file is not valid JSON.'], warnings: [], counts: {} }); }
          }} /></label>
        </div>
        {busy && <p role="status">{busy}</p>}
      </section>
      <section className="panel stack">
        <h2>Content &amp; data</h2>
        <a href={href('content')}>Catalog content and art report →</a>
        <div className="row gap">
          <button className="btn" onClick={() => setConfirmDemo(true)}>Remove demo study samples</button>
          <button className="btn danger" onClick={() => setConfirmWipe(true)}>Delete all my data…</button>
        </div>
      </section>

      {plan && (
        <Confirm title="Restore backup" confirmLabel={plan.ok ? `Restore (${restoreMode})` : 'Close'} danger={restoreMode === 'replace'} onClose={() => setPlan(null)} onConfirm={async () => {
          if (!plan.ok) return;
          const r = await applyRestore(db, plan, restoreMode);
          toast(`Restored: ${r.written} record(s) written, ${r.skipped} already present`);
          location.reload();
        }}>
          {plan.ok ? (
            <>
              <p>Checked: the file is valid. Nothing has been changed yet.</p>
              <ul className="small">{Object.entries(plan.counts).filter(([, n]) => n).map(([k, n]) => <li key={k}>{k}: {n}</li>)}</ul>
              {plan.warnings.map((w, i) => <p key={i} className="notice small">{w}</p>)}
              <fieldset><legend>How</legend><div className="choice-list">
                <label><input type="radio" checked={restoreMode === 'merge'} onChange={() => setRestoreMode('merge')} /><span>Merge (keep current data, add what's missing)</span></label>
                <label><input type="radio" checked={restoreMode === 'replace'} onChange={() => setRestoreMode('replace')} /><span>Replace everything on this device</span></label>
              </div></fieldset>
              {restoreMode === 'replace' && <p className="notice danger small">Replace deletes everything currently stored here first. If anything fails, nothing changes.</p>}
            </>
          ) : (
            <>
              <p className="notice danger">This backup can't be used. Your current data is untouched.</p>
              <ul className="small">{plan.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
            </>
          )}
        </Confirm>
      )}
      {confirmDemo && (
        <Confirm title="Remove demo study samples?" onClose={() => setConfirmDemo(false)} confirmLabel="Remove samples" onConfirm={async () => { await repo.removeDemoStudy(db); refresh(); toast('Demo samples removed'); }}>
          <p>Removes the two demo subjects and their questions. Points you earned with them stay. They won't come back automatically.</p>
        </Confirm>
      )}
      {confirmWipe && (
        <Confirm title={account ? 'Delete all your PokerMans data?' : 'Delete all data on this device?'} danger confirmLabel="Delete everything" onClose={() => { setConfirmWipe(false); setWipeText(''); }} onConfirm={async () => {
          if (wipeText !== 'DELETE') throw new Error('Type DELETE to confirm.');
          const tx = db.transaction(STORE_NAMES, 'readwrite');
          for (const s of STORE_NAMES) await tx.objectStore(s).clear();
          await tx.done;
          // Signed in: upload the now-empty game so the online copy is deleted too.
          if (account) await account.syncNow();
          db.close();
          if (!account) indexedDB.deleteDatabase(DB_NAME);
          location.hash = '';
          location.reload();
        }}>
          <p>This permanently deletes all subjects, imported photos and PDFs, questions, attempts, points, packs, cards and settings {account ? 'from your account, online and on every device' : 'from this browser'}. It can't be undone. Download a backup first if you might want it.</p>
          <label htmlFor="wipe">Type DELETE to confirm</label>
          <input id="wipe" value={wipeText} onChange={(e) => setWipeText(e.target.value)} autoComplete="off" />
        </Confirm>
      )}
    </div>
  );
}
