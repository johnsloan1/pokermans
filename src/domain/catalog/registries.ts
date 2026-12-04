import registriesJson from '../../content/config/registries.v1.json';

export interface TypeEntry { id: string; label: string; color: string; glyph: string; known: boolean }
export interface RarityEntry { id: string; label: string; symbol: string; order: number; known: boolean }
export interface FormatEntry { id: string; label: string; layout: 'standard' | 'full_art'; foil: boolean; known: boolean }
export interface KindEntry { id: string; label: string; needsCreature: boolean; known: boolean }
export interface ReleaseEntry { id: string; label: string; collectible: boolean; known: boolean }

export type Registries = typeof registriesJson;
export const registries: Registries = registriesJson;

const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());

export function typeInfo(id: string | null | undefined, reg: Registries = registries): TypeEntry {
  const key = id ?? '';
  const t = (reg.types as Record<string, { label: string; color: string; glyph: string }>)[key];
  if (t) return { id: key, ...t, known: true };
  return { id: key || 'unknown', label: key ? `${titleCase(key)} (unknown type)` : 'No type', color: '#C9C4BA', glyph: 'unknown', known: false };
}

export function rarityInfo(id: string | null | undefined, reg: Registries = registries): RarityEntry {
  const key = id ?? '';
  const r = (reg.rarities as Record<string, { label: string; symbol: string; order: number }>)[key];
  if (r) return { id: key, ...r, known: true };
  return { id: key || 'unknown', label: key ? `${titleCase(key)} (unlisted rarity)` : 'Unlisted rarity', symbol: '◇', order: 99, known: false };
}

export function formatInfo(id: string | null | undefined, reg: Registries = registries): FormatEntry {
  const key = id ?? '';
  const f = (reg.formats as Record<string, { label: string; layout: string; foil: boolean }>)[key];
  if (f) return { id: key, label: f.label, layout: f.layout === 'full_art' ? 'full_art' : 'standard', foil: f.foil, known: true };
  return { id: key || 'unknown', label: key ? `${titleCase(key)} (unknown format)` : 'Unknown format', layout: 'standard', foil: false, known: false };
}

export function kindInfo(id: string | null | undefined, reg: Registries = registries): KindEntry {
  const key = id ?? '';
  const k = (reg.kinds as Record<string, { label: string; needsCreature: boolean }>)[key];
  if (k) return { id: key, ...k, known: true };
  return { id: key || 'unknown', label: key ? titleCase(key) : 'Unknown kind', needsCreature: false, known: false };
}

export function releaseInfo(id: string | null | undefined, reg: Registries = registries): ReleaseEntry {
  const key = id ?? '';
  const r = (reg.releaseStates as Record<string, { label: string; collectible: boolean }>)[key];
  if (r) return { id: key, ...r, known: true };
  return { id: key || 'unknown', label: key ? `${titleCase(key)} (unknown state)` : 'Unknown', collectible: false, known: false };
}

export function isArtApproved(status: string | undefined, reg: Registries = registries): boolean {
  return !!status && (reg.artApprovedStatuses as string[]).includes(status);
}
