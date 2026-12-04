/**
 * Art command line.
 *   npm run art -- status
 *   npm run art -- ingest <folder>            (preview only: shows what would happen)
 *   npm run art -- ingest <folder> --apply     (install; add --move to file them into <folder>/Installed)
 *   npm run art -- add <file> <ASSET_ID>       (install one file into a named slot)
 *   npm run art -- hide <ASSET_ID>             (set status back to planned; placeholder returns)
 * Option: --status review   installs the file but keeps the placeholder until approved.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestFolder, installArt, setArtStatus, statusReport, type InstallResult } from './artInstall.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--status'));
const [cmd, a1, a2] = pos;

function printResult(r: InstallResult) {
  const head = r.ok ? (r.dryRun ? 'would install' : 'installed') : 'NOT installed';
  console.log(`  ${head} → ${r.assetId}${r.path ? ` (public/art/${r.path}, status ${r.status}, revision ${r.revision})` : ''}`);
  for (const e of r.errors) console.log(`    ✗ ${e}`);
  for (const w of r.warnings) console.log(`    ! ${w}`);
}

switch (cmd) {
  case 'status': {
    console.log('Art status (approved / total):');
    for (const r of statusReport(root)) console.log(`  ${r.role.padEnd(16)} ${String(r.approved).padStart(3)} / ${r.total}`);
    break;
  }
  case 'ingest': {
    if (!a1) { console.error('Usage: npm run art -- ingest <folder> [--apply] [--move] [--status approved|review]'); process.exit(2); }
    const lines = ingestFolder(root, resolve(a1), { apply: flag('apply'), move: flag('move'), status: opt('status') });
    if (!lines.length) console.log('No image files found.');
    let installed = 0;
    for (const l of lines) {
      console.log(`${l.file}`);
      if (l.match.kind === 'none') console.log('  ? no slot recognised from the filename — rename it (e.g. FM-001.png) or use "add"');
      else if (l.match.kind === 'ambiguous') console.log(`  ? unclear (${l.match.how}): ${l.match.candidates.slice(0, 6).join(', ')}`);
      if (l.result) { printResult(l.result); if (l.result.ok && !l.result.dryRun) installed++; }
    }
    if (!flag('apply')) console.log('\nPreview only. Nothing changed. Re-run with --apply to install.');
    else console.log(`\n${installed} file(s) installed.`);
    break;
  }
  case 'add': {
    if (!a1 || !a2) { console.error('Usage: npm run art -- add <file> <ASSET_ID> [--status approved|review]'); process.exit(2); }
    const r = installArt(root, new Uint8Array(readFileSync(resolve(a1))), a2, { status: opt('status') });
    printResult(r);
    process.exit(r.ok ? 0 : 1);
  }
  // falls through (unreachable)
  case 'hide': {
    if (!a1) { console.error('Usage: npm run art -- hide <ASSET_ID>'); process.exit(2); }
    console.log(setArtStatus(root, a1, 'planned') ? `${a1} hidden (status planned).` : `No asset ${a1}.`);
    break;
  }
  default:
    console.log('Commands: status | ingest <folder> [--apply] [--move] | add <file> <ASSET_ID> | hide <ASSET_ID>');
}
