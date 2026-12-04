import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { formatInfo, kindInfo, rarityInfo, releaseInfo, typeInfo } from '../../domain/catalog/registries';
import { CardFront } from './CardFront';
import { CardBack } from './CardBack';

/** Accessible modal dialog with focus trap via <dialog>. */
export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const onCancel = (e: Event) => { e.preventDefault(); onClose(); };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);
  return (
    <dialog ref={ref} className={`modal ${wide ? 'modal-wide' : ''}`} aria-label={title} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="btn ghost" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

/** Readable text version of every card field, plus front/back toggle and magnify. */
export function CardInspect({ card, catalog, owned, onClose, actions }: { card: CardDefinition; catalog: Catalog; owned?: number; onClose: () => void; actions?: ReactNode }) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [zoom, setZoom] = useState(false);
  const creature = card.creatureId ? catalog.creatures.get(card.creatureId) : undefined;
  const s = card.stats ?? {};
  return (
    <Modal title={`${card.name} · ${card.cardId}`} onClose={onClose} wide>
      <div className="inspect">
        <div className={`inspect-visual ${zoom ? 'zoomed' : ''}`}>
          {side === 'front' ? <CardFront card={card} catalog={catalog} /> : <CardBack catalog={catalog} />}
          <div className="row gap">
            <button className="btn" onClick={() => setSide(side === 'front' ? 'back' : 'front')}>Show {side === 'front' ? 'back' : 'front'}</button>
            <button className="btn" onClick={() => setZoom(!zoom)} aria-pressed={zoom}>{zoom ? 'Smaller' : 'Magnify'}</button>
          </div>
        </div>
        <div className="inspect-text">
          <dl className="facts">
            <dt>Card</dt><dd>{card.cardId} — {catalog.sets.get(card.setId)?.title ?? card.setId} #{card.collectorNumber}</dd>
            <dt>Kind</dt><dd>{kindInfo(card.kind).label}{card.classification ? ` · ${card.classification}` : ''}</dd>
            <dt>Type</dt><dd>{typeInfo(card.typeId).label}</dd>
            <dt>Rarity</dt><dd>{rarityInfo(card.rarity).symbol} {rarityInfo(card.rarity).label}</dd>
            <dt>Format</dt><dd>{formatInfo(card.format).label}</dd>
            <dt>Status</dt><dd>{releaseInfo(card.availability).label}</dd>
            {s.hp ? <><dt>HP</dt><dd>{s.hp}</dd></> : null}
            <dt>Weakness</dt><dd>{s.weakness ? `${typeInfo(s.weakness.type).label} ×${s.weakness.multiplier ?? 2}` : 'None'}</dd>
            <dt>Resistance</dt><dd>{s.resistance ? typeInfo(s.resistance.type).label : 'None'}</dd>
            <dt>Retreat</dt><dd>{s.retreatCost ?? 0}</dd>
            {owned !== undefined && <><dt>In binder</dt><dd>{owned}</dd></>}
          </dl>
          <h3>Moves</h3>
          <ul className="plain">
            {(card.moves ?? []).map((m, i) => (
              <li key={i}><strong>{m.name}</strong>{m.damage ? ` — ${m.damage}` : ''}{m.energy?.length ? ` (cost: ${m.energy.map((e) => typeInfo(e).label).join(', ')})` : ''}{m.effect ? `. ${m.effect}` : ''}</li>
            ))}
          </ul>
          {card.flavor && <p className="flavor-text">“{card.flavor}”</p>}
          {creature && (
            <>
              <h3>PokerDex: {creature.name}</h3>
              <p>{creature.species} · {creature.personality}</p>
              {creature.power && <p><strong>Power:</strong> {creature.power}. <strong>Drawback:</strong> {creature.drawback}.</p>}
              {creature.lore && <p>{creature.lore}</p>}
              <a href={`#/pokerdex/${creature.creatureId}`} onClick={onClose}>Open PokerDex entry</a>
            </>
          )}
          {card.artScene && <p className="muted small">Planned art: {card.artScene}</p>}
          {actions}
        </div>
      </div>
    </Modal>
  );
}
