import type { Catalog } from '../../domain/catalog/types';
import { AssetImage } from '../art';

/** Pack front: approved pack art when available, else the styled foil placeholder. Labels are always live text. */
export function PackWrapper({ catalog, assetId, label, count }: { catalog: Catalog; assetId?: string; label: string; count: number }) {
  return (
    <div className="pack-wrapper" aria-hidden="true">
      <AssetImage catalog={catalog} assetId={assetId} alt="" className="pack-art" eager fallback={<span className="pack-ph">PokerMans<small>{assetId ? `art pending · ${assetId}` : 'art pending'}</small></span>} />
      <span className="pack-labels"><small>{label}</small><small>{count} cards</small></span>
    </div>
  );
}
