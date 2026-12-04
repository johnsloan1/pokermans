import type { Catalog } from '../../domain/catalog/types';
import { AssetImage } from '../art';

/** The universal back asset, stored once. Every card uses this exact component. */
export const CARD_BACK_ASSET_ID = 'SHARED-BACK';

function Wordmark({ flip = false }: { flip?: boolean }) {
  return <text x="50" y={flip ? 18 : 128} textAnchor="middle" transform={flip ? 'rotate(180 50 15)' : undefined} className="cb-word">PokerMans</text>;
}

/** Placeholder back: generic original geometry (indigo vortex, QuestionaBall), near-180° symmetric. */
export function CardBack({ catalog, className = '' }: { catalog: Catalog; className?: string }) {
  return <div className={`card-back ${className}`}><AssetImage catalog={catalog} assetId={CARD_BACK_ASSET_ID} alt="Card back" eager fallback={<PlaceholderBack />} /></div>;
}

function PlaceholderBack() {
  return (
    <div className="card-back-ph" role="img" aria-label="Card back (placeholder design)">
      <svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="cb-vortex" cx="50%" cy="50%" r="70%">
            <stop offset="0" stopColor="#4a4ad0" />
            <stop offset="0.55" stopColor="#272a8a" />
            <stop offset="1" stopColor="#14164d" />
          </radialGradient>
        </defs>
        <rect width="100" height="140" rx="5" fill="url(#cb-vortex)" />
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M50 70 Q 70 40 95 30" stroke="rgba(160,170,255,0.18)" strokeWidth="2.2" fill="none" transform={`rotate(${i * 30} 50 70)`} />
        ))}
        {[[18, 32], [82, 108], [20, 104], [80, 36], [50, 22], [50, 118]].map(([x, y], i) => (
          <path key={i} d={`M${x} ${y - 3} L${x + 1} ${y - 1} L${x + 3} ${y} L${x + 1} ${y + 1} L${x} ${y + 3} L${x - 1} ${y + 1} L${x - 3} ${y} L${x - 1} ${y - 1}Z`} fill="#f3e9c8" opacity="0.8" />
        ))}
        <g transform="translate(50 70)">
          <circle r="21" fill="#f4ecd6" stroke="#1b1840" strokeWidth="2" />
          <path d="M-21 0 A21 21 0 0 1 21 0 Z" fill="#7d4bc2" stroke="#1b1840" strokeWidth="2" />
          <rect x="-21" y="-2" width="42" height="4" fill="#1b1840" />
          <circle r="7.5" fill="#f4ecd6" stroke="#1b1840" strokeWidth="2" />
          <text y="3.6" textAnchor="middle" fontSize="10" fontWeight="800" fill="#7d4bc2">?</text>
        </g>
        <Wordmark />
        <Wordmark flip />
        <rect x="3" y="3" width="94" height="134" rx="4" fill="none" stroke="#c9b8ff" strokeOpacity="0.5" strokeWidth="1" />
      </svg>
    </div>
  );
}
