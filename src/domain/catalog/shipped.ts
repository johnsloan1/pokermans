import creatureJson from '../../content/catalog/CREATURE_CATALOG.json';
import cardJson from '../../content/catalog/CARD_CATALOG.json';
import manifestCsv from '../../content/catalog/ASSET_MANIFEST.csv?raw';
import supplementCsv from '../../content/catalog/ASSET_MANIFEST.supplement.csv?raw';
import { parseManifest } from './manifest';
import type { CatalogBundle } from './types';

/** The supplied base catalog, loaded unchanged from the original files. */
export function baseBundle(): CatalogBundle {
  return {
    bundleId: 'base-0.1',
    schemaVersion: creatureJson.schemaVersion,
    catalogVersion: creatureJson.catalogVersion,
    creatures: creatureJson.creatures as CatalogBundle['creatures'],
    sets: cardJson.sets as CatalogBundle['sets'],
    cards: cardJson.cards as CatalogBundle['cards'],
    // Supplied manifest first, then rows the build added (human portraits). Same columns.
    assets: [...parseManifest(manifestCsv), ...parseManifest(supplementCsv)],
  };
}

/** Expansion bundles shipped in src/content/catalog/expansions/*.json (auto-discovered). */
export function shippedExpansions(): CatalogBundle[] {
  const mods = import.meta.glob('../../content/catalog/expansions/*.json', { eager: true, import: 'default' });
  return Object.keys(mods).sort().map((k) => mods[k] as CatalogBundle);
}
