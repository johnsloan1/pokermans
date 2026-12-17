import type { CSSProperties } from 'react';
import type { Catalog } from '../../domain/catalog/types';
import { AssetImage } from '../art';

/** Ribbon colour per set, taken from the wrapper's asset ID prefix (FM-PACK-001 → FM). */
const SET_RIBBON: Record<string, string> = {
  FM: '#1d5fae',
  BM: '#b23a1f',
  ST: '#5b3aa8',
  RG: '#1f7a3a',
  ALL: '#b8770f',
  RL: '#33302c',
};

/** "First Mistakes Booster" → ["First Mistakes", "Booster"]: the set name prints big, the pack kind small.
 *  Admin gifts carry a "(gift)" suffix, which moves into the small line ("Booster · Gift"). */
export function splitPackLabel(label: string): [string, string | undefined] {
  const gift = /\s*\(gift\)$/i.test(label);
  const base = label.replace(/\s*\(gift\)$/i, '').trim();
  const m = /^(.*?\S)\s+(Booster|Gift Pack|Pack)$/i.exec(base);
  if (!m) return [base, gift ? 'Gift' : undefined];
  return [m[1], gift && !/gift/i.test(m[2]) ? `${m[2]} · Gift` : m[2]];
}

/** Pack front: approved pack art when available, else the styled foil placeholder.
 *  The title and card count stay live text, styled to look printed on the foil under a gloss film. */
export function PackWrapper({ catalog, assetId, label, count }: { catalog: Catalog; assetId?: string; label: string; count: number }) {
  const [title, kind] = splitPackLabel(label);
  const ribbon = SET_RIBBON[(assetId ?? '').split('-')[0]] ?? '#2b2560';
  return (
    <div className="pack-wrapper" aria-hidden="true" style={{ '--pack-ribbon': ribbon } as CSSProperties}>
      <AssetImage catalog={catalog} assetId={assetId} alt="" className="pack-art" eager fallback={<span className="pack-ph">PokerMans<small>{assetId ? `art pending · ${assetId}` : 'art pending'}</small></span>} />
      <span className="pack-print">
        <span className="pack-ribbon">
          <span className="pack-title">{title}</span>
          {kind && <span className="pack-kind">{kind}</span>}
        </span>
        <span className="pack-count"><b>{count}</b>cards</span>
      </span>
      <span className="pack-gloss" />
    </div>
  );
}
