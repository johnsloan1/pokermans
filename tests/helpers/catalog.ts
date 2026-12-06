import { buildCatalog } from '../../src/domain/catalog/loader';
import { baseBundle } from '../../src/domain/catalog/shipped';

/**
 * The base catalog with one card's art marked unfinished, so tests can still
 * cover a card that is not released yet (every shipped card now has art).
 */
export function catalogWithUnfinishedCard(cardId = 'FM-056') {
  const bundle = baseBundle();
  const artId = bundle.cards!.find((c) => c.cardId === cardId)!.artAssetId;
  bundle.assets = bundle.assets!.map((a) => (a.asset_id === artId ? { ...a, status: 'planned' } : a));
  return buildCatalog([bundle]).catalog;
}
