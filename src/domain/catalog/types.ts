// Catalog types mirror the supplied JSON field names exactly. Do not rename.

export interface Weakness {
  type: string;
  multiplier?: number;
  value?: number;
}

export interface CardStats {
  hp?: number | null;
  weakness?: Weakness | null;
  resistance?: Weakness | null;
  retreatCost?: number | null;
}

export interface Move {
  name: string;
  damage?: number | string | null;
  energy?: string[];
  effect?: string;
}

export interface Creature {
  creatureId: string;
  name: string;
  inspirationInternal?: string;
  typeId: string;
  species?: string;
  personality?: string;
  design?: string;
  palette?: string[];
  power?: string;
  drawback?: string;
  lore?: string;
  canonVersion?: number;
  status?: string;
  refAssetId?: string;
  defaultStats?: CardStats;
  defaultMoves?: Move[];
  artConcepts?: Record<string, string>;
  [extra: string]: unknown;
}

export interface CardSet {
  setId: string;
  title: string;
  advertisedCardCount?: number;
  status?: string;
}

export interface CardDefinition {
  cardId: string;
  setId: string;
  collectorNumber: number;
  kind: string;
  creatureId?: string | null;
  /** Battle cards: the other creature in the fight (creatureId is the first-named one). */
  opponentId?: string;
  format: string;
  rarity: string;
  classification?: string;
  name: string;
  typeId?: string | null;
  species?: string;
  stats?: CardStats;
  moves?: Move[];
  flavor?: string;
  artAssetId?: string | null;
  artScene?: string;
  availability: string;
  [extra: string]: unknown;
}

export interface AssetRow {
  asset_id: string;
  role: string;
  path: string;
  aspect: string;
  target_width: string;
  target_height: string;
  creature_id: string;
  card_id: string;
  status: string;
  revision: string;
  reference_version: string;
  notes: string;
}

/** One loadable bundle: the base catalog or an expansion. Any part may be empty. */
export interface CatalogBundle {
  bundleId: string;
  schemaVersion: number;
  catalogVersion?: string;
  creatures?: Creature[];
  sets?: CardSet[];
  cards?: CardDefinition[];
  assets?: AssetRow[];
}

export interface Catalog {
  creatures: Map<string, Creature>;
  sets: Map<string, CardSet>;
  cards: Map<string, CardDefinition>;
  assets: Map<string, AssetRow>;
  bundles: string[];
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  where: string;
  message: string;
}
