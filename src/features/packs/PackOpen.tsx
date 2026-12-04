import { useState } from 'react';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import * as repo from '../../adapters/storage/repo';
import { PackReveal } from '../../components/cards/PackReveal';
import { PackWrapper } from '../../components/cards/PackWrapper';
import { packDefinitions, wrapperFor } from '../../domain/economy/packs';
import { useSound } from '../../components/ui';

export function PackOpen({ packId }: { packId: string }) {
  const { db, catalog, refresh } = useApp();
  const sound = useSound();
  const pack = useData(async (d) => (await d.get('packs', packId)) as repo.PackInstance | undefined, [packId]);
  const [busy, setBusy] = useState(false);
  const [torn, setTorn] = useState(false);
  const [animate, setAnimate] = useState<Set<number>>(new Set()); // only cards flipped during this visit animate
  if (pack === undefined) return null;
  if (!pack) return <p className="panel">Pack not found. <a href={href('shop')}>Shop</a></p>;

  const reveal = async (idx: number[] | 'all') => {
    setBusy(true);
    setAnimate(new Set([...animate, ...(idx === 'all' ? pack.cardIds.map((_, i) => i) : idx)]));
    try { await repo.revealCards(db, pack.id, idx); sound('flip'); refresh(); } finally { setBusy(false); }
  };
  const started = pack.status !== 'unopened' || torn;

  return (
    <div>
      <p className="breadcrumb"><a href={href('shop')}>← Shop</a></p>
      <h1>{pack.label} {pack.mode === 'demo' && <span className="chip demo">DEMO</span>}</h1>
      {!started ? (
        <div className="panel stack" style={{ alignItems: 'center', display: 'flex', flexDirection: 'column' }}>
          <PackWrapper catalog={catalog} assetId={wrapperFor(packDefinitions.find((d) => d.packDefId === pack.packDefId), pack.id)} label={pack.label} count={pack.cardIds.length} />
          <p className="muted small">The contents were sealed when you redeemed it, so they won't change if you leave or reload.</p>
          <button className="btn primary big" onClick={() => setTorn(true)} autoFocus>Open pack</button>
          <a href={href('')}>Keep it for later</a>
        </div>
      ) : (
        <div className="panel">
          <p className="muted small">Click, tap or press Enter on a card to flip it. Or reveal them all at once.</p>
          <PackReveal pack={pack} catalog={catalog} busy={busy} animate={animate} onReveal={(i) => reveal([i])} onRevealAll={() => reveal('all')} />
          {pack.status === 'opened' && (
            <div className="row gap" style={{ justifyContent: 'center', marginTop: 16 }}>
              <a className="btn primary" href={href('binder')}>Go to binder</a>
              <a className="btn" href={href('shop')}>Back to shop</a>
              <a className="btn" href={href('')}>Headquarters</a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
