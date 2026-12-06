import { useEffect, useState } from 'react';
import { useApp } from '../app/store';
import { href, navigate } from '../app/router';
import * as repo from '../adapters/storage/repo';
import { CardFront } from './cards/CardFront';
import { Modal } from './cards/CardInspect';

/**
 * "NEW ACHIEVEMENT": checks for newly earned achievement cards whenever game data
 * changes (never in the middle of a study round) and shows each one once.
 */
export function AchievementReveal({ paused }: { paused: boolean }) {
  const { db, catalog, mode, version, refresh } = useApp();
  const [shown, setShown] = useState<repo.AchievementRecord | null>(null);

  useEffect(() => {
    if (paused) return;
    let live = true;
    (async () => {
      const fresh = await repo.grantAchievements(db, catalog, mode);
      if (fresh.length) { refresh(); return; } // re-runs with the new data
      const unseen = await repo.unseenAchievements(db);
      if (live) setShown(unseen[0] ?? null);
    })().catch(() => { /* never block the game over this */ });
    return () => { live = false; };
  }, [db, catalog, mode, version, paused, refresh]);

  if (!shown || paused) return null;
  const card = catalog.cards.get(shown.cardId);
  const close = async (to?: string) => {
    await repo.markAchievementSeen(db, shown.key);
    setShown(null);
    refresh();
    if (to) navigate(to);
  };
  return (
    <Modal title="New achievement" onClose={() => close()}>
      <div className="achievement stack">
        <p className="achievement-kicker">🏆 New achievement</p>
        <p className="achievement-text">{shown.text}</p>
        {card && <div className="achievement-card"><CardFront card={card} catalog={catalog} /></div>}
        <p className="small muted">{card ? `${card.name} joined your binder. Achievement cards can't be found in packs or the shop.` : 'It’s in your binder.'}</p>
        <div className="row gap">
          <button className="btn primary big" onClick={() => close()}>Awesome!</button>
          <a className="btn" href={href('binder')} onClick={(e) => { e.preventDefault(); void close('binder'); }}>See my binder</a>
        </div>
      </div>
    </Modal>
  );
}
