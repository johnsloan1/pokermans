import type { Catalog } from '../../domain/catalog/types';
import { rarityInfo } from '../../domain/catalog/registries';
import type { PackInstance } from '../../adapters/storage/repo';
import { CardFront } from './CardFront';
import { CardBack } from './CardBack';

/**
 * Persistent reveal: state lives in the pack instance, so a reload resumes the
 * same committed cards. Tap/click/Enter flips one; "Reveal all" skips the rest.
 */
export function PackReveal({ pack, catalog, onReveal, onRevealAll, busy, animate = new Set<number>() }: { pack: PackInstance; catalog: Catalog; onReveal: (i: number) => void; onRevealAll: () => void; busy: boolean; animate?: Set<number> }) {
  const remaining = pack.revealed.filter((r) => !r).length;
  return (
    <div className="pack-reveal">
      <ul className="reveal-row" role="list">
        {pack.cardIds.map((id, i) => {
          const card = catalog.cards.get(id);
          const shown = pack.revealed[i];
          const r = card ? rarityInfo(card.rarity) : null;
          return (
            <li key={i} className={`reveal-slot ${shown ? 'shown' : ''} ${r ? `rarity-${r.id}` : ''}`}>
              {shown ? (
                <div className={animate.has(i) ? 'flip-in' : undefined}>
                  {card ? <CardFront card={card} catalog={catalog} /> : <div className="missing-card">Unknown card {id}</div>}
                  <p className="reveal-caption">
                    <span className={`badge ${pack.wasNew[i] ? 'badge-new' : 'badge-dupe'}`}>{pack.wasNew[i] ? 'New!' : 'Duplicate'}</span>{' '}
                    {r && <span>{r.symbol} {r.label}</span>}
                  </p>
                </div>
              ) : (
                <button className="card-button flip-target" onClick={() => onReveal(i)} disabled={busy} aria-label={`Flip card ${i + 1} of ${pack.cardIds.length}`}>
                  <CardBack catalog={catalog} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {remaining > 0 && <button className="btn" onClick={onRevealAll} disabled={busy}>Reveal all ({remaining})</button>}
    </div>
  );
}
