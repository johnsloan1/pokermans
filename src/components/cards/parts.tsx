import type { CardDefinition, Catalog, Move } from '../../domain/catalog/types';
import { rarityInfo } from '../../domain/catalog/registries';
import { AssetImage } from '../art';
import { TypeIcon, useCardArt } from './TypeIcon';

export function RarityMark({ rarity, showLabel = false }: { rarity: string; showLabel?: boolean }) {
  const r = rarityInfo(rarity);
  const art = useCardArt(r.known ? `UI-RARITY-${r.id.toUpperCase()}` : null);
  return (
    <span className={`rarity-mark rarity-${r.known ? r.id : 'unknown'}`} title={r.label} aria-label={`Rarity: ${r.label}`}>
      {art ? <img className="rarity-art" src={art} alt="" aria-hidden="true" /> : <span aria-hidden="true">{r.symbol}</span>}
      {showLabel && <span className="rarity-label"> {r.label}</span>}
    </span>
  );
}

/** Neutral silhouette used for every missing or unapproved art asset. */
export function PlaceholderArt({ label, sub }: { label: string; sub?: string }) {
  return (
    <div className="art-placeholder" role="img" aria-label={`${label}: artwork pending`}>
      <svg viewBox="0 0 100 60" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="ph-stripes" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="3" height="6" fill="rgba(0,0,0,0.05)" />
          </pattern>
        </defs>
        <rect width="100" height="60" fill="url(#ph-stripes)" />
        <ellipse cx="50" cy="40" rx="15" ry="12" fill="rgba(0,0,0,0.16)" />
        <circle cx="50" cy="23" r="9" fill="rgba(0,0,0,0.16)" />
      </svg>
      <span className="art-placeholder-label">Art pending<br /><small>{sub ?? label}</small></span>
    </div>
  );
}

/** Resolves a manifest asset; only approved assets (or an Art Studio preview) load. Falls back to the placeholder on any failure. */
export function ArtSlot({ catalog, assetId, label, className = '' }: { catalog: Catalog; assetId?: string | null; label: string; className?: string }) {
  return (
    <div className={`art-slot ${className}`}>
      <AssetImage catalog={catalog} assetId={assetId} alt={label} fallback={<PlaceholderArt label={label} sub={assetId ?? 'no asset id'} />} />
    </div>
  );
}

export function AttackRow({ move }: { move: Move }) {
  const energy = move.energy ?? [];
  return (
    <div className="attack-row">
      <span className="attack-cost" aria-label={energy.length ? `Cost: ${energy.join(', ')}` : 'No cost'}>
        {energy.map((e, i) => <TypeIcon key={i} typeId={e} size="1.25em" />)}
      </span>
      <span className="attack-main">
        <span className="attack-name">{move.name}</span>
        {move.effect ? <span className="attack-effect">{move.effect}</span> : null}
      </span>
      {move.damage !== undefined && move.damage !== null && move.damage !== '' && move.damage !== 0
        ? <span className="attack-damage">{move.damage}</span> : <span className="attack-damage" />}
    </div>
  );
}

/** Which holo texture a foil card uses: legendary cards sparkle, full-art cards get the cosmic sheen, other holos the rainbow. */
export function foilTextureId(card: { rarity?: string | null }, fullArt: boolean): string {
  if (card.rarity === 'legendary') return 'FX-HOLO-SPARKLE';
  return fullArt ? 'FX-HOLO-COSMIC' : 'FX-HOLO-RAINBOW';
}

/** Holo sheen over the art only. Uses the chosen texture (falling back to the rainbow one) once approved, else a CSS gradient. */
export function FoilOverlay({ texture = 'FX-HOLO-RAINBOW' }: { texture?: string }) {
  const chosen = useCardArt(texture);
  const rainbow = useCardArt('FX-HOLO-RAINBOW');
  const tex = chosen ?? rainbow;
  return <div className={`foil ${tex ? 'foil-tex' : ''}`} aria-hidden="true" style={tex ? { ['--foil-tex' as string]: `url("${tex}")` } : undefined} />;
}

/** Density class so long text shrinks instead of clipping. */
export function textDensity(card: CardDefinition): string {
  const len = (card.moves ?? []).reduce((s, m) => s + m.name.length + (m.effect?.length ?? 0), 0) + (card.flavor?.length ?? 0);
  return len > 260 ? 'dense-3' : len > 170 ? 'dense-2' : len > 110 ? 'dense-1' : '';
}
