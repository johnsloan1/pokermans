import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { CardFront } from './CardFront';

export interface GridItem { card: CardDefinition; quantity?: number; favorite?: boolean; owned?: boolean }

/** Responsive grid of card buttons. Each opens the inspector. */
export function CardGrid({ items, catalog, onOpen, hideUnownedArt }: { items: GridItem[]; catalog: Catalog; onOpen: (c: CardDefinition) => void; hideUnownedArt?: boolean }) {
  if (!items.length) return <p className="muted">No cards match.</p>;
  return (
    <ul className="card-grid" role="list">
      {items.map(({ card, quantity, favorite, owned }) => (
        <li key={card.cardId} className={owned === false ? 'unowned' : ''}>
          <button className="card-button" onClick={() => onOpen(card)} aria-label={`Inspect ${card.name} ${card.cardId}${owned === false ? ', not owned' : quantity ? `, owned ${quantity}` : ''}`}>
            <CardFront card={card} catalog={catalog} silhouette={owned === false && hideUnownedArt} />
          </button>
          <div className="card-caption">
            <span>{card.cardId}</span>
            {favorite && <span aria-label="Favorite">♥</span>}
            {owned === false ? <span className="muted">missing</span> : quantity ? <span className="qty">×{quantity}</span> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
