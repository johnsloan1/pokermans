/**
 * Art intake: pure helpers shared by the browser Art Studio, the `npm run art`
 * CLI and the dev-server install endpoint. No runtime imports, so Node can run
 * this file directly (type stripping) without a bundler.
 */
import type { AssetRow } from './types';

export type ImageFormat = 'png' | 'jpeg' | 'webp' | 'svg' | 'gif';
export interface ImageInfo { format: ImageFormat; ext: string; width?: number; height?: number }

const EXT: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp', svg: 'svg', gif: 'gif' };

/** Identify an image by its bytes (not its filename) and read its pixel size. */
export function sniffImage(b: Uint8Array): ImageInfo | null {
  const u32be = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u16be = (o: number) => (b[o] << 8) | b[o + 1];
  const u16le = (o: number) => b[o] | (b[o + 1] << 8);
  const u24le = (o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
  const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG') {
    return { format: 'png', ext: EXT.png, width: u32be(16), height: u32be(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const m = b[o + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { o += 2; continue; }
      const len = u16be(o + 2);
      // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { format: 'jpeg', ext: EXT.jpeg, height: u16be(o + 5), width: u16be(o + 7) };
      }
      o += 2 + len;
    }
    return { format: 'jpeg', ext: EXT.jpeg };
  }
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8X') return { format: 'webp', ext: EXT.webp, width: u24le(24) + 1, height: u24le(27) + 1 };
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { format: 'webp', ext: EXT.webp, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8 ') return { format: 'webp', ext: EXT.webp, width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    return { format: 'webp', ext: EXT.webp };
  }
  if (b.length >= 10 && ascii(0, 3) === 'GIF') return { format: 'gif', ext: EXT.gif, width: u16le(6), height: u16le(8) };
  const head = new TextDecoder().decode(b.subarray(0, Math.min(b.length, 2048))).trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) {
    const vb = head.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    return { format: 'svg', ext: EXT.svg, width: vb ? Number(vb[1]) : undefined, height: vb ? Number(vb[2]) : undefined };
  }
  return null;
}

/** SVGs may carry scripts; only plain drawings are accepted. */
export function svgProblems(text: string): string[] {
  const p: string[] = [];
  if (/<script[\s>]/i.test(text)) p.push('SVG contains <script>.');
  if (/\son[a-z]+\s*=/i.test(text)) p.push('SVG contains event handlers (on…=).');
  if (/(href|src)\s*=\s*["']\s*(https?:|javascript:|\/\/)/i.test(text)) p.push('SVG links to external or script URLs.');
  if (/<foreignObject[\s>]/i.test(text)) p.push('SVG contains <foreignObject>.');
  return p;
}

export interface FitReport { ok: boolean; errors: string[]; warnings: string[] }

/** Checks an image against its manifest row. Errors block installing; warnings don't. */
export function checkFit(asset: AssetRow, info: ImageInfo | null, byteLength?: number): FitReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!info) return { ok: false, errors: ['Not a recognised image (PNG, JPEG, WebP, GIF or SVG).'], warnings };
  if (info.format === 'gif') warnings.push('GIF is low quality for card art; PNG or WebP is better.');
  const wantVector = /\.svg$/i.test(asset.path);
  if (wantVector && info.format !== 'svg') warnings.push('The manifest expects an SVG here; a raster image will work but won\'t scale as cleanly.');
  if (byteLength && byteLength > 12 * 1024 * 1024) warnings.push(`File is ${(byteLength / 1048576).toFixed(1)} MB; consider compressing (WebP) so phones load it quickly.`);
  const m = asset.aspect.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  if (m && info.width && info.height) {
    const want = Number(m[1]) / Number(m[2]);
    const got = info.width / info.height;
    const off = Math.abs(got - want) / want;
    if (off > 0.15) errors.push(`Shape is ${info.width}×${info.height} (${got.toFixed(2)}:1) but this slot needs ${asset.aspect} (${want.toFixed(2)}:1). It would be badly cropped. Re-export at ${asset.aspect}${asset.target_width ? `, e.g. ${asset.target_width}×${asset.target_height}` : ''}.`);
    else if (off > 0.02) warnings.push(`Shape is ${info.width}×${info.height}, slightly off ${asset.aspect}; edges will be trimmed ${Math.round(off * 100)}% to fit.`);
  }
  const tw = Number(asset.target_width) || 0;
  const th = Number(asset.target_height) || 0;
  if (info.format !== 'svg' && info.width && info.height && tw && th && (info.width < tw * 0.5 || info.height < th * 0.5)) {
    warnings.push(`Only ${info.width}×${info.height}; target is ${tw}×${th}. It may look soft on large screens.`);
  }
  return { ok: errors.length === 0, errors, warnings };
}

const norm = (s: string) => s.toUpperCase().replace(/\.[A-Z0-9]+$/, '').replace(/[\s_.]+/g, '-');
/** True when `id` occurs in `hay` not glued to further letters/digits (FM-001 must not match FM-0012). */
function hasToken(hay: string, id: string): boolean {
  let i = hay.indexOf(id);
  while (i >= 0) {
    const before = hay[i - 1];
    const after = hay[i + id.length];
    if ((!before || !/[A-Z0-9]/.test(before)) && (!after || !/[A-Z0-9]/.test(after))) return true;
    i = hay.indexOf(id, i + 1);
  }
  return false;
}

const ROLE_WORDS: [RegExp, string][] = [
  [/MASTER|TURNAROUND|REFERENCE-SHEET|MODEL-SHEET/, 'master'],
  [/EXPRESSION/, 'expressions'],
  [/POWER|SEQUENCE/, 'power_sequence'],
  [/PORTRAIT/, 'portrait'],
];
const SHARED_WORDS: [RegExp, string][] = [
  [/CARD-?BACK|(^|-)BACK($|-)/, 'SHARED-BACK'],
  [/LOGO|WORDMARK/, 'SHARED-LOGO'],
  [/QUESTION-?A-?BALL/, 'SHARED-QUESTIONABALL'],
];

export type MatchResult =
  | { kind: 'match'; assetId: string; how: string }
  | { kind: 'ambiguous'; candidates: string[]; how: string }
  | { kind: 'none' };

/**
 * Suggest which manifest row a file is for, from its name only. Never guesses
 * between equally good candidates: those come back as "ambiguous".
 * Examples: "FM-001.png", "fm_001 final.webp", "PM-C0003 master v2.png",
 * "Chickapu expressions.png", "HUMAN-ASH-PORTRAIT.png", "Ash Ketchup portrait.png", "card back.png".
 */
export function matchFile(filename: string, assets: AssetRow[], names?: { creatures?: Record<string, string>; humans?: Record<string, string> }): MatchResult {
  const n = norm(filename.split(/[\\/]/).pop() ?? filename);
  const ids = assets.map((a) => a.asset_id.toUpperCase());
  const exact = assets.filter((a) => hasToken(n, a.asset_id.toUpperCase()));
  if (exact.length) {
    // Prefer the longest id (PM-C0001-MASTER over anything shorter it contains).
    const best = exact.sort((a, b) => b.asset_id.length - a.asset_id.length);
    if (best.length === 1 || best[0].asset_id.length > best[1].asset_id.length) return { kind: 'match', assetId: best[0].asset_id, how: 'asset id in filename' };
  }
  const byCard = assets.filter((a) => a.card_id && a.role === 'card_art' && hasToken(n, a.card_id.toUpperCase()));
  if (byCard.length === 1) return { kind: 'match', assetId: byCard[0].asset_id, how: `card ${byCard[0].card_id}` };
  const role = ROLE_WORDS.find(([re]) => re.test(n))?.[1];
  // Creature by id or by name.
  let creature = assets.map((a) => a.creature_id).find((c) => c && hasToken(n, c.toUpperCase()));
  if (!creature && names?.creatures) {
    creature = Object.entries(names.creatures).find(([, name]) => hasToken(n, norm(name)))?.[0];
  }
  if (creature && role && role !== 'portrait') {
    const hit = assets.filter((a) => a.creature_id === creature && a.role === role);
    if (hit.length === 1) return { kind: 'match', assetId: hit[0].asset_id, how: `${creature} ${role}` };
  }
  if (role === 'portrait' || names?.humans) {
    const human = Object.entries(names?.humans ?? {}).find(([hid, name]) => hasToken(n, norm(name)) || hasToken(n, hid.replace(/^HUMAN-/, '')))?.[0];
    if (human && (role === 'portrait' || !creature)) {
      const id = `${human}-PORTRAIT`;
      if (ids.includes(id)) return { kind: 'match', assetId: id, how: `${names?.humans?.[human] ?? human} portrait` };
    }
  }
  const shared = SHARED_WORDS.find(([re]) => re.test(n))?.[1];
  if (shared && ids.includes(shared) && !creature) return { kind: 'match', assetId: shared, how: 'shared asset' };
  if (creature) {
    const cands = assets.filter((a) => a.creature_id === creature && a.role !== 'provisional_reference').map((a) => a.asset_id);
    if (cands.length) return { kind: 'ambiguous', candidates: cands, how: `mentions ${creature}; say which slot` };
  }
  if (exact.length > 1) return { kind: 'ambiguous', candidates: exact.map((a) => a.asset_id), how: 'several ids in filename' };
  return { kind: 'none' };
}

/** Manifest path with its extension swapped to the real file type. */
export function installPath(asset: AssetRow, info: ImageInfo): string {
  return asset.path.replace(/\.[A-Za-z0-9]+$/, '') + '.' + info.ext;
}

/** Roles that are not shown in the game and must not be installed through the art pipeline. */
export const NON_GAME_ROLES = new Set(['provisional_reference']);
export const APPROVAL_STATUSES = ['approved', 'final'] as const;

// ---- CSV row editing that leaves every other line byte-for-byte unchanged ----

export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let f = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(f); f = ''; }
    else f += c;
  }
  out.push(f);
  return out;
}

export function joinCsvLine(fields: string[]): string {
  return fields.map((f) => (/[",\r\n]/.test(f) ? `"${f.replace(/"/g, '""')}"` : f)).join(',');
}

export interface ManifestEdit { path?: string; status?: string; bumpRevision?: boolean }

/** Edit one row of a manifest CSV by asset_id. Returns null if the id isn't in this file. */
export function editManifestRow(csv: string, assetId: string, edit: ManifestEdit): { csv: string; before: Record<string, string>; after: Record<string, string> } | null {
  const eol = csv.includes('\r\n') ? '\r\n' : '\n';
  const lines = csv.split(/\r?\n/);
  const header = splitCsvLine(lines[0] ?? '');
  const col = (name: string) => header.indexOf(name);
  if (col('asset_id') < 0) throw new Error('Manifest has no asset_id column');
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const f = splitCsvLine(lines[i]);
    if (f[col('asset_id')] !== assetId) continue;
    const before = Object.fromEntries(header.map((h, k) => [h, f[k] ?? '']));
    if (edit.path !== undefined && col('path') >= 0) f[col('path')] = edit.path;
    if (edit.status !== undefined && col('status') >= 0) f[col('status')] = edit.status;
    if (edit.bumpRevision && col('revision') >= 0) f[col('revision')] = String((Number(f[col('revision')]) || 0) + 1);
    const after = Object.fromEntries(header.map((h, k) => [h, f[k] ?? '']));
    lines[i] = joinCsvLine(f);
    return { csv: lines.join(eol), before, after };
  }
  return null;
}
