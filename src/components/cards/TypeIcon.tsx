import { createContext, useContext } from 'react';
import { typeInfo } from '../../domain/catalog/registries';
import type { Catalog } from '../../domain/catalog/types';
import { useAssetSrc } from '../art';

/** Catalog for card-part icons (type, rarity, holo texture). Without it, the drawn fallbacks show. */
export const CardArtCatalog = createContext<Catalog | null>(null);

/** Approved art URL for an asset id from the card catalog context, else null. */
export function useCardArt(assetId: string | null, catalog?: Catalog | null): string | null {
  const ctx = useContext(CardArtCatalog);
  const cat = catalog ?? ctx;
  const src = useAssetSrc(cat ?? EMPTY, cat ? assetId : null);
  return src?.url ?? null;
}
const EMPTY = { assets: new Map() } as unknown as Catalog;

// Original simple glyphs, consistent 2px-ish stroke at 24×24.
const GLYPHS: Record<string, JSX.Element> = {
  bolt: <path d="M13 2 5 14h6l-1 8 8-12h-6l1-8z" fill="currentColor" />,
  flame: <path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 2 4 1-2 1-5 1-8z" fill="currentColor" />,
  drop: <path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" fill="currentColor" />,
  leaf: <path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15zm0 0 8-8" fill="currentColor" stroke="#0006" strokeWidth="1.2" />,
  eye: <g fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z" /><path d="M12 9a3 3 0 1 1-3 3" /></g>,
  fist: <path d="M7 9h10v8a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V9zm0 0V7a1.5 1.5 0 0 1 3 0m0 2V6a1.5 1.5 0 0 1 3 0v3m0 0V7a1.5 1.5 0 0 1 3 0v2" fill="currentColor" stroke="#0006" strokeWidth="1" />,
  rock: <path d="M4 17 7 8l6-4 6 5 1 8-8 3z" fill="currentColor" stroke="#0006" strokeWidth="1" />,
  wisp: <path d="M12 3c4 3 6 6 6 10a6 6 0 0 1-12 0c0-2 1-3 2-4 0 2 1 3 2 3-1-4 0-7 2-9zm-2 11a1 1 0 1 0 0 .1m4-.1a1 1 0 1 0 0 .1" fill="currentColor" />,
  star: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" fill="currentColor" />,
  flake: <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" /><path d="m10 5 2 2 2-2m-4 14 2-2 2 2" /></g>,
  wing: <path d="M3 18c3-1 5-4 6-8 1 2 3 3 5 3-1-3 0-7 3-10 1 6 3 9 4 15-4-2-8-2-12 0-2 1-4 1-6 0z" fill="currentColor" />,
  feather: <path d="M20 4C11 4 6 10 6 18l-2 2m2-2c8 0 12-6 14-14zM9 15l6-6" fill="currentColor" stroke="#0006" strokeWidth="1.1" />,
  unknown: <g><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><text x="12" y="16.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">?</text></g>,
  neutral: <circle cx="12" cy="12" r="6" fill="currentColor" />,
};

export function TypeIcon({ typeId, size = '1em', title, catalog }: { typeId: string | null | undefined; size?: string; title?: string; catalog?: Catalog | null }) {
  const t = typeId === 'neutral' || typeId === 'colorless' ? { id: 'neutral', label: 'Any energy', color: '#D9D4C7', glyph: 'neutral', known: true } : typeInfo(typeId);
  const label = title ?? t.label;
  const art = useCardArt(t.known ? `UI-TYPE-${t.id.toUpperCase()}` : null, catalog);
  if (art) return <img className="type-icon type-art" src={art} style={{ width: size, height: size }} alt={label} title={label} />;
  return (
    <span className="type-icon" style={{ background: t.color, width: size, height: size }} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{GLYPHS[t.glyph] ?? GLYPHS.unknown}</svg>
    </span>
  );
}
