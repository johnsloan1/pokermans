import type { AssetRow } from './types';

/** RFC-4180-ish CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

export const MANIFEST_COLUMNS = [
  'asset_id', 'role', 'path', 'aspect', 'target_width', 'target_height',
  'creature_id', 'card_id', 'status', 'revision', 'reference_version', 'notes',
] as const;

export function parseManifest(text: string): AssetRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const idx = MANIFEST_COLUMNS.map((c) => header.indexOf(c));
  if (idx[0] < 0 || idx[2] < 0) throw new Error('Manifest is missing asset_id or path columns');
  return rows.map((r) => {
    const o: Record<string, string> = {};
    MANIFEST_COLUMNS.forEach((c, i) => { o[c] = idx[i] >= 0 ? (r[idx[i]] ?? '').trim() : ''; });
    return o as unknown as AssetRow;
  });
}

/**
 * A safe asset path is relative, uses forward slashes, has no scheme, no `..`,
 * no leading slash or drive letter, and only conservative characters.
 */
export function isSafeAssetPath(path: string): boolean {
  if (!path || path.length > 300) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) return false; // scheme or drive letter
  if (path.startsWith('/') || path.startsWith('\\')) return false;
  if (path.includes('\\')) return false;
  const parts = path.split('/');
  if (parts.some((p) => p === '..' || p === '.' || p === '')) return false;
  return /^[A-Za-z0-9._\-/]+$/.test(path);
}

/** Public URL for an asset path. Assets are served from public/art/. */
export function assetUrl(path: string, base = '', revision?: string): string | null {
  if (!isSafeAssetPath(path)) return null;
  // ?r=<revision> busts the browser cache when art is replaced at the same path.
  return `${base}art/${path}${revision && revision !== '0' ? `?r=${encodeURIComponent(revision)}` : ''}`;
}
