import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { CardFront } from './CardFront';
import { HiddenCard } from './HiddenCard';

export interface GridItem { card: CardDefinition; quantity?: number; favorite?: boolean; owned?: boolean }

/**
 * Responsive grid of cards. Owned cards open the inspector. Cards you don't own
 * (owned === false) show only their name on a plain silhouette and can't be opened:
 * nothing of a card shows until a pack, prize or purchase gives it to you.
 */
export function CardGrid({ items, catalog, onOpen }: { items: GridItem[]; catalog: Catalog; onOpen: (c: CardDefinition) => void }) {
  if (!items.length) return <p className="muted">No cards match.</p>;
  return (
    <ul className="card-grid" role="list">
      {items.map(({ card, quantity, favorite, owned }) => (
        <li key={card.cardId} className={owned === false ? 'unowned' : ''}>
          {owned === false ? <HiddenCard card={card} catalog={catalog} look="silhouette" /> : (
            <button className="card-button" onClick={() => onOpen(card)} aria-label={`Inspect ${card.name} ${card.cardId}${quantity ? `, owned ${quantity}` : ''}`}>
              <CardFront card={card} catalog={catalog} />
            </button>
          )}
          <div className="card-caption">
            <span>{card.cardId}</span>
            {favorite && <span aria-label="Favorite">♥</span>}
            {owned === false ? <span className="muted">not found yet</span> : quantity ? <span className="qty">×{quantity}</span> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
