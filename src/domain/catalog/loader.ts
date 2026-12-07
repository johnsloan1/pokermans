import type { AssetRow, CardDefinition, CardSet, Catalog, CatalogBundle, Creature, ValidationIssue } from './types';
import { isSafeAssetPath } from './manifest';
import { isArtApproved, kindInfo } from './registries';

export const CATALOG_SCHEMA_VERSIONS = [1];

export const ID_PATTERNS = {
  creature: /^PM-C\d{4,}$/,
  set: /^[A-Z][A-Z0-9]{1,7}$/,
  card: /^[A-Z][A-Z0-9]{1,7}-\d{3,}$/,
  asset: /^[A-Za-z0-9][A-Za-z0-9_-]{1,80}$/,
};

export function emptyCatalog(): Catalog {
  return { creatures: new Map(), sets: new Map(), cards: new Map(), assets: new Map(), bundles: [] };
}

function err(where: string, message: string): ValidationIssue { return { level: 'error', where, message }; }
function warn(where: string, message: string): ValidationIssue { return { level: 'warning', where, message }; }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validates a bundle against an existing catalog. Returns issues; any `error`
 * means the bundle must not be committed. Never mutates inputs.
 */
export function validateBundle(bundle: CatalogBundle, existing: Catalog = emptyCatalog()): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isObj(bundle)) return [err('bundle', 'Not an object')];
  if (!CATALOG_SCHEMA_VERSIONS.includes(bundle.schemaVersion)) issues.push(err('schemaVersion', `Unsupported schemaVersion ${String(bundle.schemaVersion)}`));
  if (typeof bundle.bundleId !== 'string' || !bundle.bundleId) issues.push(err('bundleId', 'bundleId is required'));

  const creatures = bundle.creatures ?? [];
  const sets = bundle.sets ?? [];
  const cards = bundle.cards ?? [];
  const assets = bundle.assets ?? [];
  for (const [name, arr] of [['creatures', creatures], ['sets', sets], ['cards', cards], ['assets', assets]] as const) {
    if (!Array.isArray(arr)) issues.push(err(name, 'must be an array'));
  }
  if (issues.some((i) => i.level === 'error')) return issues;

  const seen = new Set<string>();
  const creatureIds = new Set(existing.creatures.keys());
  const setIds = new Set(existing.sets.keys());
  const assetIds = new Set(existing.assets.keys());

  for (const c of creatures as Creature[]) {
    const w = `creature ${c?.creatureId ?? '?'}`;
    if (!isObj(c)) { issues.push(err('creatures', 'entry is not an object')); continue; }
    if (typeof c.creatureId !== 'string' || !ID_PATTERNS.creature.test(c.creatureId)) issues.push(err(w, 'malformed creatureId'));
    if (typeof c.name !== 'string' || !c.name.trim()) issues.push(err(w, 'name required'));
    if (typeof c.typeId !== 'string') issues.push(err(w, 'typeId required'));
    if (existing.creatures.has(c.creatureId)) issues.push(err(w, 'creatureId already exists (IDs are permanent; use a new ID)'));
    if (seen.has('c:' + c.creatureId)) issues.push(err(w, 'duplicate creatureId in bundle'));
    seen.add('c:' + c.creatureId);
    creatureIds.add(c.creatureId);
  }
  for (const s of sets as CardSet[]) {
    const w = `set ${s?.setId ?? '?'}`;
    if (!isObj(s)) { issues.push(err('sets', 'entry is not an object')); continue; }
    if (typeof s.setId !== 'string' || !ID_PATTERNS.set.test(s.setId)) issues.push(err(w, 'malformed setId'));
    if (typeof s.title !== 'string' || !s.title.trim()) issues.push(err(w, 'title required'));
    if (existing.sets.has(s.setId)) issues.push(err(w, 'setId already exists'));
    if (seen.has('s:' + s.setId)) issues.push(err(w, 'duplicate setId in bundle'));
    seen.add('s:' + s.setId);
    setIds.add(s.setId);
  }
  for (const a of assets as AssetRow[]) {
    const w = `asset ${a?.asset_id ?? '?'}`;
    if (!isObj(a)) { issues.push(err('assets', 'entry is not an object')); continue; }
    if (typeof a.asset_id !== 'string' || !ID_PATTERNS.asset.test(a.asset_id)) issues.push(err(w, 'malformed asset_id'));
    if (!isSafeAssetPath(a.path)) issues.push(err(w, `unsafe or invalid asset path "${a.path}"`));
    if (existing.assets.has(a.asset_id)) issues.push(err(w, 'asset_id already exists'));
    if (seen.has('a:' + a.asset_id)) issues.push(err(w, 'duplicate asset_id in bundle'));
    seen.add('a:' + a.asset_id);
    assetIds.add(a.asset_id);
  }
  const collector = new Set<string>();
  for (const cd of existing.cards.values()) collector.add(`${cd.setId}#${cd.collectorNumber}`);
  for (const c of cards as CardDefinition[]) {
    const w = `card ${c?.cardId ?? '?'}`;
    if (!isObj(c)) { issues.push(err('cards', 'entry is not an object')); continue; }
    if (typeof c.cardId !== 'string' || !ID_PATTERNS.card.test(c.cardId)) issues.push(err(w, 'malformed cardId'));
    if (existing.cards.has(c.cardId)) issues.push(err(w, 'cardId already exists (existing definitions are never overwritten)'));
    if (seen.has('k:' + c.cardId)) issues.push(err(w, 'duplicate cardId in bundle'));
    seen.add('k:' + c.cardId);
    if (typeof c.name !== 'string' || !c.name.trim()) issues.push(err(w, 'name required'));
    if (!setIds.has(c.setId)) issues.push(err(w, `setId "${c.setId}" does not exist`));
    if (typeof c.collectorNumber !== 'number' || !Number.isInteger(c.collectorNumber) || c.collectorNumber < 0) issues.push(err(w, 'collectorNumber must be a non-negative integer'));
    else {
      const k = `${c.setId}#${c.collectorNumber}`;
      if (collector.has(k)) issues.push(err(w, `collector number ${c.collectorNumber} already used in set ${c.setId}`));
      collector.add(k);
    }
    if (typeof c.kind !== 'string') issues.push(err(w, 'kind required'));
    else if (!kindInfo(c.kind).known) issues.push(warn(w, `unknown kind "${c.kind}" (renders with fallback)`));
    if (kindInfo(c.kind).needsCreature && !c.creatureId) issues.push(err(w, 'creature card needs creatureId'));
    if (c.creatureId && !creatureIds.has(c.creatureId)) issues.push(err(w, `creatureId "${c.creatureId}" does not exist`));
    if (c.opponentId !== undefined && (typeof c.opponentId !== 'string' || !creatureIds.has(c.opponentId))) issues.push(err(w, `opponentId "${String(c.opponentId)}" does not exist`));
    if (c.artAssetId && !assetIds.has(c.artAssetId)) issues.push(warn(w, `artAssetId "${c.artAssetId}" not in manifest (placeholder will show)`));
    if (typeof c.format !== 'string' || typeof c.rarity !== 'string') issues.push(err(w, 'format and rarity required'));
    if (typeof c.availability !== 'string') issues.push(err(w, 'availability required'));
    if (c.moves !== undefined && !Array.isArray(c.moves)) issues.push(err(w, 'moves must be an array'));
  }
  return issues;
}

/** Adds a validated bundle into a new catalog object (inputs untouched). Throws on errors. */
export function mergeBundle(catalog: Catalog, bundle: CatalogBundle): Catalog {
  const issues = validateBundle(bundle, catalog);
  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length) throw new CatalogError(errors);
  const next: Catalog = {
    creatures: new Map(catalog.creatures),
    sets: new Map(catalog.sets),
    cards: new Map(catalog.cards),
    assets: new Map(catalog.assets),
    bundles: [...catalog.bundles, bundle.bundleId],
  };
  for (const c of bundle.creatures ?? []) next.creatures.set(c.creatureId, c);
  for (const s of bundle.sets ?? []) next.sets.set(s.setId, s);
  for (const a of bundle.assets ?? []) next.assets.set(a.asset_id, a);
  for (const c of bundle.cards ?? []) next.cards.set(c.cardId, c);
  return next;
}

export class CatalogError extends Error {
  constructor(public issues: ValidationIssue[]) {
    super(issues.map((i) => `${i.where}: ${i.message}`).join('; '));
  }
}

export interface CatalogDiff {
  addCreatures: string[];
  addSets: string[];
  addCards: string[];
  addAssets: string[];
  conflicts: string[];
}

/** Preview what a bundle would add, before committing. */
export function diffBundle(catalog: Catalog, bundle: CatalogBundle): CatalogDiff {
  const d: CatalogDiff = { addCreatures: [], addSets: [], addCards: [], addAssets: [], conflicts: [] };
  for (const c of bundle.creatures ?? []) (catalog.creatures.has(c.creatureId) ? d.conflicts : d.addCreatures).push(c.creatureId);
  for (const s of bundle.sets ?? []) (catalog.sets.has(s.setId) ? d.conflicts : d.addSets).push(s.setId);
  for (const c of bundle.cards ?? []) (catalog.cards.has(c.cardId) ? d.conflicts : d.addCards).push(c.cardId);
  for (const a of bundle.assets ?? []) (catalog.assets.has(a.asset_id) ? d.conflicts : d.addAssets).push(a.asset_id);
  return d;
}

export function buildCatalog(bundles: CatalogBundle[]): { catalog: Catalog; rejected: { bundleId: string; issues: ValidationIssue[] }[] } {
  let catalog = emptyCatalog();
  const rejected: { bundleId: string; issues: ValidationIssue[] }[] = [];
  for (const b of bundles) {
    try { catalog = mergeBundle(catalog, b); }
    catch (e) { rejected.push({ bundleId: b?.bundleId ?? '?', issues: e instanceof CatalogError ? e.issues : [err('bundle', String(e))] }); }
  }
  return { catalog: releaseFinishedCards(catalog), rejected };
}

/** Cards in a set ordered by collector number (never by array index). */
export function cardsInSet(catalog: Catalog, setId: string): CardDefinition[] {
  return [...catalog.cards.values()].filter((c) => c.setId === setId).sort((a, b) => a.collectorNumber - b.collectorNumber);
}

export function cardsForCreature(catalog: Catalog, creatureId: string): CardDefinition[] {
  return [...catalog.cards.values()].filter((c) => c.creatureId === creatureId || c.opponentId === creatureId).sort((a, b) => a.setId.localeCompare(b.setId) || a.collectorNumber - b.collectorNumber);
}

/**
 * Owner rule (2026-12-05): a planned card becomes a real prize ("released") as soon
 * as its card illustration is approved in the manifest. Retired cards stay retired.
 */
export function releaseFinishedCards(catalog: Catalog): Catalog {
  for (const [id, c] of catalog.cards) {
    if (c.availability !== 'planned' || !c.artAssetId) continue;
    const a = catalog.assets.get(c.artAssetId);
    if (a && isArtApproved(a.status)) catalog.cards.set(id, { ...c, availability: 'released' });
  }
  return catalog;
}
