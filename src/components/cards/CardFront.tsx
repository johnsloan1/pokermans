import type { CardDefinition, Catalog } from '../../domain/catalog/types';
import { formatInfo, kindInfo, typeInfo, rarityInfo } from '../../domain/catalog/registries';
import { TypeIcon, CardArtCatalog } from './TypeIcon';
import { ArtSlot, AttackRow, FoilOverlay, foilTextureId, RarityMark, textDensity, PlaceholderArt } from './parts';

export interface CardFrontProps {
  card: CardDefinition;
  catalog: Catalog;
  /** Render as an unowned silhouette (art hidden, text kept). */
  silhouette?: boolean;
  className?: string;
}

/**
 * Live-rendered card. All printed values come from the card snapshot, never
 * the creature's defaults. Layout scales with the card's own width (container units).
 */
export function CardFront({ card, catalog, silhouette = false, className = '' }: CardFrontProps) {
  const fmt = formatInfo(card.format);
  const t = typeInfo(card.typeId);
  const kind = kindInfo(card.kind);
  const stats = card.stats ?? {};
  const set = catalog.sets.get(card.setId);
  const fullArt = fmt.layout === 'full_art';
  const label = `${card.name} card art`;
  const art = silhouette
    ? <div className="art-slot"><PlaceholderArt label={card.name} sub="Not in your binder yet" /></div>
    : <ArtSlot catalog={catalog} assetId={card.artAssetId} label={label} />;

  return (
    <CardArtCatalog.Provider value={catalog}>
    <article
      className={`card-front fmt-${fmt.id} ${fullArt ? 'layout-full' : 'layout-standard'} ${fmt.foil ? 'is-foil' : ''} ${textDensity(card)} ${className}`}
      style={{ ['--type-color' as string]: t.color }}
      aria-label={`${card.name}, ${card.cardId}, ${rarityInfo(card.rarity).label}`}
    >
      {fullArt && <div className="full-art-bg">{art}{fmt.foil && <FoilOverlay texture={foilTextureId(card, fullArt)} />}</div>}
      <div className="card-inner">
        <header className="card-header">
          <span className="card-class">{card.classification ?? kind.label}</span>
          <h3 className="card-name">{card.name}</h3>
          {stats.hp ? <span className="card-hp"><small>HP</small>{stats.hp}</span> : null}
          {card.typeId || kind.needsCreature ? <TypeIcon typeId={card.typeId} size="1.6em" /> : null}
        </header>
        {!fullArt && (
          <div className="card-art-frame">
            {art}
            {fmt.foil && <FoilOverlay texture={foilTextureId(card, fullArt)} />}
          </div>
        )}
        {fullArt && <div className="full-art-spacer" />}
        <div className="card-species">
          {kind.known ? (card.species ?? kind.label) : `${kind.label} card`}
          {!t.known && card.typeId ? <span className="warn-chip"> · unknown type “{card.typeId}”</span> : null}
        </div>
        <div className="card-body">
          <div className="card-attacks">
            {(card.moves ?? []).length ? (card.moves ?? []).map((m, i) => <AttackRow key={i} move={m} />) : <p className="card-none">No moves listed.</p>}
          </div>
          <div className="card-wrr">
            <span><small>weakness</small>{stats.weakness ? <><TypeIcon typeId={stats.weakness.type} size="1.1em" />×{stats.weakness.multiplier ?? stats.weakness.value ?? 2}</> : '—'}</span>
            <span><small>resistance</small>{stats.resistance ? <><TypeIcon typeId={stats.resistance.type} size="1.1em" />{stats.resistance.value ?? stats.resistance.multiplier ?? ''}</> : '—'}</span>
            <span><small>retreat</small>{stats.retreatCost ? Array.from({ length: Math.min(stats.retreatCost, 5) }, (_, i) => <TypeIcon key={i} typeId="neutral" size="1em" />) : '—'}</span>
          </div>
          {card.flavor ? <p className="card-flavor">{card.flavor}</p> : null}
        </div>
        <footer className="card-footer">
          <span>{card.setId} {String(card.collectorNumber).padStart(3, '0')}/{set?.advertisedCardCount ?? '?'}</span>
          <RarityMark rarity={card.rarity} />
          <span className="card-format">{fmt.known ? fmt.label : card.format}</span>
        </footer>
      </div>
    </article>
    </CardArtCatalog.Provider>
  );
}
