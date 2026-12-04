/**
 * Installs art files into the project: copies the image to public/art/<path>,
 * archives any previous file, and updates the manifest row (path, status, revision).
 * Used by `npm run art` and by the dev server's Art Studio "Install" button.
 * Runs on Node directly (type stripping) — keep to erasable TypeScript.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { AssetRow } from '../src/domain/catalog/types.ts';
import {
  checkFit, editManifestRow, installPath, matchFile, NON_GAME_ROLES, sniffImage, splitCsvLine, svgProblems, type MatchResult,
} from '../src/domain/catalog/artIntake.ts';

export const MANIFEST_FILES = ['src/content/catalog/ASSET_MANIFEST.csv', 'src/content/catalog/ASSET_MANIFEST.supplement.csv'];
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg)$/i;

export interface LoadedManifest { file: string; rows: AssetRow[] }

export function loadManifests(root: string): LoadedManifest[] {
  return MANIFEST_FILES.filter((f) => existsSync(join(root, f))).map((file) => {
    const lines = readFileSync(join(root, file), 'utf8').split(/\r?\n/).filter((l) => l.trim());
    const header = splitCsvLine(lines[0]);
    const rows = lines.slice(1).map((l) => {
      const f = splitCsvLine(l);
      return Object.fromEntries(header.map((h, i) => [h, (f[i] ?? '').trim()])) as unknown as AssetRow;
    });
    return { file, rows };
  });
}

export function allAssets(root: string): AssetRow[] {
  return loadManifests(root).flatMap((m) => m.rows);
}

export function displayNames(root: string): { creatures: Record<string, string>; humans: Record<string, string> } {
  const creatures: Record<string, string> = {};
  const humans: Record<string, string> = {};
  try {
    const c = JSON.parse(readFileSync(join(root, 'src/content/catalog/CREATURE_CATALOG.json'), 'utf8'));
    for (const x of c.creatures ?? []) creatures[x.creatureId] = x.name;
  } catch { /* names are only a matching aid */ }
  try {
    const h = JSON.parse(readFileSync(join(root, 'src/content/humans/HUMAN_CAST.json'), 'utf8'));
    for (const x of h.cast ?? []) humans[x.humanId] = x.name;
  } catch { /* ignore */ }
  return { creatures, humans };
}

export function suggest(root: string, filename: string): MatchResult {
  return matchFile(filename, allAssets(root).filter((a) => !NON_GAME_ROLES.has(a.role)), displayNames(root));
}

export interface InstallResult {
  assetId: string;
  ok: boolean;
  errors: string[];
  warnings: string[];
  path?: string;
  status?: string;
  revision?: string;
  dryRun: boolean;
}

const APPROVED = new Set(['approved', 'final']);

export function installArt(root: string, bytes: Uint8Array, assetId: string, opts: { status?: string; dryRun?: boolean } = {}): InstallResult {
  const status = opts.status ?? 'approved';
  const dryRun = !!opts.dryRun;
  const base: InstallResult = { assetId, ok: false, errors: [], warnings: [], dryRun };
  if (!/^[a-z_]+$/.test(status)) return { ...base, errors: [`Invalid status "${status}".`] };
  const manifests = loadManifests(root);
  const where = manifests.find((m) => m.rows.some((r) => r.asset_id === assetId));
  const asset = where?.rows.find((r) => r.asset_id === assetId);
  if (!where || !asset) return { ...base, errors: [`No manifest row with asset id ${assetId}.`] };
  if (NON_GAME_ROLES.has(asset.role)) return { ...base, errors: [`${assetId} is a ${asset.role} row (reference only) and is never shown in the game.`] };
  const info = sniffImage(bytes);
  const fit = checkFit(asset, info, bytes.length);
  const errors = [...fit.errors];
  const warnings = [...fit.warnings];
  if (info?.format === 'svg') errors.push(...svgProblems(new TextDecoder().decode(bytes)));
  if (asset.creature_id && asset.role !== 'master' && asset.role !== 'pack_art') {
    const master = manifests.flatMap((m) => m.rows).find((r) => r.creature_id === asset.creature_id && r.role === 'master');
    if (master && !APPROVED.has(master.status)) warnings.push(`${master.asset_id} (the master design for ${asset.creature_id}) isn't approved yet; the manifest says to approve the master before derivative art.`);
  }
  if (errors.length || !info) return { ...base, errors, warnings };

  const newPath = installPath(asset, info);
  const publicDir = join(root, 'public', 'art');
  const dest = join(publicDir, newPath);
  if (!dest.startsWith(publicDir)) return { ...base, errors: ['Unsafe path in manifest.'], warnings };
  const manifestFile = join(root, where.file);
  const edited = editManifestRow(readFileSync(manifestFile, 'utf8'), assetId, { path: newPath, status, bumpRevision: true });
  if (!edited) return { ...base, errors: ['Could not edit manifest row.'], warnings };
  const result: InstallResult = { ...base, ok: true, warnings, path: newPath, status, revision: edited.after.revision };
  if (dryRun) return result;

  // Keep earlier versions out of the shipped folder but don't lose them.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const old of new Set([asset.path, newPath])) {
    const p = join(publicDir, old);
    if (existsSync(p)) {
      const arch = join(root, 'art-archive', `${old}.r${asset.revision || '0'}.${stamp}`);
      mkdirSync(dirname(arch), { recursive: true });
      renameSync(p, arch);
    }
  }
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, bytes);
  writeFileSync(manifestFile, edited.csv);
  return result;
}

/** Hide an asset again (back to "planned"); the file stays where it is. */
export function setArtStatus(root: string, assetId: string, status: string): boolean {
  for (const m of loadManifests(root)) {
    const file = join(root, m.file);
    const edited = editManifestRow(readFileSync(file, 'utf8'), assetId, { status });
    if (edited) { writeFileSync(file, edited.csv); return true; }
  }
  return false;
}

export interface IngestLine { file: string; match: MatchResult; result?: InstallResult; movedTo?: string }

/**
 * Process every image in a folder. Files whose name clearly identifies one slot
 * are installed (when apply=true); anything unclear is left alone and reported.
 * With move=true, installed files are moved into "<folder>/Installed/".
 */
export function ingestFolder(root: string, dir: string, opts: { apply?: boolean; status?: string; move?: boolean } = {}): IngestLine[] {
  const out: IngestLine[] = [];
  const files = readdirSync(dir).filter((f) => IMAGE_EXT.test(f) && !f.startsWith('.') && statSync(join(dir, f)).isFile()).sort();
  const claimed = new Map<string, string>();
  for (const f of files) {
    const match = suggest(root, f);
    const line: IngestLine = { file: f, match };
    if (match.kind === 'match') {
      if (claimed.has(match.assetId)) {
        line.match = { kind: 'ambiguous', candidates: [match.assetId], how: `${claimed.get(match.assetId)} is also for ${match.assetId}; keep one` };
      } else {
        claimed.set(match.assetId, f);
        line.result = installArt(root, new Uint8Array(readFileSync(join(dir, f))), match.assetId, { status: opts.status, dryRun: !opts.apply });
        if (opts.apply && opts.move && line.result.ok) {
          const doneDir = join(dir, 'Installed');
          mkdirSync(doneDir, { recursive: true });
          let target = join(doneDir, f);
          if (existsSync(target)) target = join(doneDir, `${Date.now()}-${basename(f)}`);
          renameSync(join(dir, f), target);
          line.movedTo = target;
        }
      }
    }
    out.push(line);
  }
  return out;
}

export function statusReport(root: string): { role: string; approved: number; total: number }[] {
  const by = new Map<string, { approved: number; total: number }>();
  for (const a of allAssets(root)) {
    if (NON_GAME_ROLES.has(a.role)) continue;
    const x = by.get(a.role) ?? { approved: 0, total: 0 };
    x.total++;
    if (APPROVED.has(a.status)) x.approved++;
    by.set(a.role, x);
  }
  return [...by].map(([role, v]) => ({ role, ...v }));
}
