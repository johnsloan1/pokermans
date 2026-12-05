import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { CardBack } from './CardBack';
import { CardArtCatalog } from './TypeIcon';

/**
 * A card you don't own yet. Nothing of the card itself shows: no art, rarity,
 * type, powers or text. Only its name, on either the card back (shop) or a plain
 * silhouette (binder, PokerDex). The silhouette is the same generic shape for
 * every card, so it gives nothing away.
 */
export function HiddenCard({ card, catalog, look = 'back' }: { card: CardDefinition; catalog: Catalog; look?: 'back' | 'silhouette' }) {
  return (
    <CardArtCatalog.Provider value={catalog}>
      <div className={`hidden-card hidden-${look}`} role="img" aria-label={`${card.name}, not found yet`}>
        {look === 'back' ? <CardBack catalog={catalog} /> : (
          <div className="mystery-card" aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
              <ellipse cx="50" cy="66" rx="24" ry="20" />
              <circle cx="50" cy="34" r="15" />
              <text x="50" y="40" textAnchor="middle" fontSize="16" fontWeight="700">?</text>
            </svg>
          </div>
        )}
        <div className="hidden-card-label"><strong>{card.name}</strong></div>
      </div>
    </CardArtCatalog.Provider>
  );
}
