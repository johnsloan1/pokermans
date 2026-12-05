import { describe, expect, it, beforeEach } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { checkFit, editManifestRow, matchFile, sniffImage, svgProblems } from '../src/domain/catalog/artIntake';
import { allAssets, displayNames, ingestFolder, installArt, setArtStatus } from '../scripts/artInstall';
import { assetUrl } from '../src/domain/catalog/manifest';
import { baseBundle } from '../src/domain/catalog/shipped';
import { buildCatalog } from '../src/domain/catalog/loader';
import { packDefinitions, wrapperFor } from '../src/domain/economy/packs';

/** A real, decodable solid-colour PNG. */
export function makePng(w: number, h: number, rgb = [200, 160, 40]): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

const ROOT = resolve(__dirname, '..');
const assets = allAssets(ROOT);
const names = displayNames(ROOT);
const asset = (id: string) => assets.find((a) => a.asset_id === id)!;

describe('image sniffing and fit', () => {
  it('reads format and size from bytes, not the filename', () => {
    expect(sniffImage(makePng(30, 18))).toMatchObject({ format: 'png', width: 30, height: 18, ext: 'png' });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20, 0x03, 0, 0, 0, 0, 0, 0]);
    expect(sniffImage(jpeg)).toMatchObject({ format: 'jpeg', width: 800, height: 600, ext: 'jpg' });
    const webp = new Uint8Array(30);
    webp.set(new TextEncoder().encode('RIFF'), 0); webp.set(new TextEncoder().encode('WEBPVP8X'), 8);
    webp[24] = 0x07; webp[25] = 0x07; webp[27] = 0x37; webp[28] = 0x04; // 1800 x 1080
    expect(sniffImage(webp)).toMatchObject({ format: 'webp', width: 1800, height: 1080 });
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"></svg>'))).toMatchObject({ format: 'svg', width: 400, height: 100 });
    expect(sniffImage(new TextEncoder().encode('hello world, not an image'))).toBeNull();
  });
  it('blocks the wrong shape, warns on slightly-off or small images', () => {
    const art = asset('FM-001-ART'); // 5:3
    expect(checkFit(art, { format: 'png', ext: 'png', width: 1800, height: 1080 }).ok).toBe(true);
    const square = checkFit(art, { format: 'png', ext: 'png', width: 1024, height: 1024 });
    expect(square.ok).toBe(false);
    expect(square.errors[0]).toMatch(/needs 5:3/);
    const close = checkFit(art, { format: 'png', ext: 'png', width: 1792, height: 1024 });
    expect(close.ok).toBe(true);
    expect(close.warnings.join(' ')).toMatch(/slightly off/);
    expect(checkFit(art, { format: 'png', ext: 'png', width: 500, height: 300 }).warnings.join(' ')).toMatch(/soft/);
    expect(checkFit(art, null).ok).toBe(false);
  });
  it('rejects SVGs that could run code', () => {
    expect(svgProblems('<svg><script>alert(1)</script></svg>')).toHaveLength(1);
    expect(svgProblems('<svg onload="x()"></svg>').length).toBeGreaterThan(0);
    expect(svgProblems('<svg><image href="https://evil.example/x.png"/></svg>').length).toBeGreaterThan(0);
    expect(svgProblems('<svg viewBox="0 0 10 10"><circle r="4"/></svg>')).toEqual([]);
  });
});

describe('filename matching', () => {
  const m = (f: string) => matchFile(f, assets.filter((a) => a.role !== 'provisional_reference'), names);
  it.each([
    ['FM-001.png', 'FM-001-ART'],
    ['fm_001 final.webp', 'FM-001-ART'],
    ['FM-043-ART.png', 'FM-043-ART'],
    ['PM-C0003 master v2.png', 'PM-C0003-MASTER'],
    ['PM-C0003-MASTER.png', 'PM-C0003-MASTER'],
    ['Chickapu expressions.png', 'PM-C0001-EXPRESSIONS'],
    ['chickapu power sequence.jpg', 'PM-C0001-POWER'],
    ['Ash Ketchup portrait.png', 'HUMAN-ASH-PORTRAIT'],
    ['HUMAN-OATS-PORTRAIT.png', 'HUMAN-OATS-PORTRAIT'],
    ['card back.png', 'SHARED-BACK'],
    ['PokerMans logo.svg', 'SHARED-LOGO'],
    ['FM-PACK-009.png', 'FM-PACK-009'],
  ])('%s → %s', (file, id) => {
    expect(m(file)).toMatchObject({ kind: 'match', assetId: id });
  });
  it('never guesses: unclear names are ambiguous, unknown names are none', () => {
    expect(m('Chickapu.png').kind).toBe('ambiguous');
    expect(m('FM-0012.png').kind).toBe('none');
    expect(m('ChatGPT Image Dec 4, 2026, 10_15_02 AM.png').kind).toBe('none');
  });
});

describe('manifest editing', () => {
  it('changes only the target row; every other line stays byte-identical', () => {
    const csv = readFileSync(join(ROOT, 'src/content/catalog/ASSET_MANIFEST.csv'), 'utf8');
    const out = editManifestRow(csv, 'FM-001-ART', { path: 'assets/cards/FM/FM-001.png', status: 'approved', bumpRevision: true })!;
    const a = csv.split(/\r?\n/); const b = out.csv.split(/\r?\n/);
    expect(out.csv.includes('\r\n')).toBe(csv.includes('\r\n'));
    expect(b.length).toBe(a.length);
    const changed = a.map((l, i) => (l === b[i] ? null : i)).filter((x) => x !== null);
    expect(changed).toHaveLength(1);
    expect(b[changed[0]!]).toMatch(/^FM-001-ART,card_art,assets\/cards\/FM\/FM-001\.png,5:3,1800,1080,PM-C0001,FM-001,approved,\d+,/);
    expect(b[changed[0]!]).toContain('"Confident wings spread in sunny meadow, sparks near tail."');
    expect(editManifestRow(csv, 'NOPE', { status: 'approved' })).toBeNull();
  });
});

describe('installing art (temp copy of the project)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'pm-art-'));
    for (const p of ['src/content/catalog/ASSET_MANIFEST.csv', 'src/content/catalog/ASSET_MANIFEST.supplement.csv', 'src/content/catalog/CREATURE_CATALOG.json', 'src/content/humans/HUMAN_CAST.json']) {
      mkdirSync(join(root, p, '..'), { recursive: true });
      cpSync(join(ROOT, p), join(root, p));
    }
    // Start from "no art installed yet", whatever real art the project has by now.
    const mp = join(root, 'src/content/catalog/ASSET_MANIFEST.csv');
    writeFileSync(mp, readFileSync(mp, 'utf8').replace(/,approved,\d+,/g, ',planned,0,'));
  });
  const row = (id: string) => allAssets(root).find((a) => a.asset_id === id)!;

  it('copies the file, fixes the extension, approves and bumps the revision', () => {
    const r = installArt(root, makePng(90, 54), 'FM-001-ART');
    expect(r.ok).toBe(true);
    expect(r.path).toBe('assets/cards/FM/FM-001.png');
    expect(existsSync(join(root, 'public/art/assets/cards/FM/FM-001.png'))).toBe(true);
    expect(row('FM-001-ART')).toMatchObject({ status: 'approved', revision: '1', path: 'assets/cards/FM/FM-001.png' });
    expect(r.warnings.join(' ')).toMatch(/master/); // derivative before master approved
  });
  it('replacing art archives the old file outside public/', () => {
    installArt(root, makePng(90, 54, [1, 2, 3]), 'FM-001-ART');
    installArt(root, makePng(90, 54, [9, 9, 9]), 'FM-001-ART');
    expect(row('FM-001-ART').revision).toBe('2');
    const arch = readdirSync(join(root, 'art-archive/assets/cards/FM'));
    expect(arch.some((f) => f.startsWith('FM-001.png.r1'))).toBe(true);
  });
  it('wrong shape, non-images and reference-only rows change nothing', () => {
    const before = readFileSync(join(root, 'src/content/catalog/ASSET_MANIFEST.csv'), 'utf8');
    expect(installArt(root, makePng(64, 64), 'FM-001-ART').ok).toBe(false);
    expect(installArt(root, new TextEncoder().encode('not an image'), 'FM-001-ART').ok).toBe(false);
    expect(installArt(root, makePng(80, 60), 'PM-C0001-CONCEPT').errors[0]).toMatch(/reference only/);
    expect(installArt(root, makePng(64, 64), 'NOT-A-SLOT').ok).toBe(false);
    expect(readFileSync(join(root, 'src/content/catalog/ASSET_MANIFEST.csv'), 'utf8')).toBe(before);
    expect(existsSync(join(root, 'public'))).toBe(false);
  });
  it('portraits install into the supplement manifest', () => {
    expect(installArt(root, makePng(64, 64), 'HUMAN-ASH-PORTRAIT').ok).toBe(true);
    expect(readFileSync(join(root, 'src/content/catalog/ASSET_MANIFEST.supplement.csv'), 'utf8')).toMatch(/HUMAN-ASH-PORTRAIT,portrait,assets\/humans\/HUMAN-ASH.png,1:1,1024,1024,,,approved,\d+/);
  });
  it('--status review installs the file but keeps the placeholder; hide reverts', () => {
    expect(installArt(root, makePng(64, 64), 'SHARED-BACK', { status: 'review' }).ok).toBe(false); // 1:1 is wrong for a 63:88 back
    expect(installArt(root, makePng(63, 88), 'SHARED-BACK', { status: 'review' }).ok).toBe(true);
    expect(row('SHARED-BACK').status).toBe('review');
    setArtStatus(root, 'SHARED-BACK', 'approved');
    expect(row('SHARED-BACK').status).toBe('approved');
    setArtStatus(root, 'SHARED-BACK', 'planned');
    expect(row('SHARED-BACK').status).toBe('planned');
  });
  it('folder ingest: preview changes nothing; apply installs clear matches and files them', () => {
    const inbox = join(root, 'inbox');
    mkdirSync(inbox);
    writeFileSync(join(inbox, 'FM-002.png'), makePng(90, 54));
    writeFileSync(join(inbox, 'Chickapu master.png'), makePng(90, 60));
    writeFileSync(join(inbox, 'mystery.png'), makePng(90, 54));
    writeFileSync(join(inbox, 'FM-003.png'), makePng(50, 50)); // wrong shape
    writeFileSync(join(inbox, 'notes.txt'), 'ignored');
    const dry = ingestFolder(root, inbox);
    expect(dry.map((l) => l.file)).toEqual(['Chickapu master.png', 'FM-002.png', 'FM-003.png', 'mystery.png']);
    expect(existsSync(join(root, 'public'))).toBe(false);
    const done = ingestFolder(root, inbox, { apply: true, move: true });
    expect(done.filter((l) => l.result?.ok).map((l) => l.result!.assetId).sort()).toEqual(['FM-002-ART', 'PM-C0001-MASTER']);
    expect(readdirSync(join(inbox, 'Installed')).sort()).toEqual(['Chickapu master.png', 'FM-002.png']);
    expect(readdirSync(inbox).sort()).toEqual(['FM-003.png', 'Installed', 'mystery.png', 'notes.txt']);
  });
});

describe('art wiring', () => {
  it('portrait rows load with the base catalog without validation errors', () => {
    const { catalog, rejected } = buildCatalog([baseBundle()]) as ReturnType<typeof buildCatalog> & { rejected: unknown[] };
    expect(rejected ?? []).toHaveLength(0);
    expect(catalog.assets.get('HUMAN-ASH-PORTRAIT')?.role).toBe('portrait');
    expect(catalog.assets.get('FM-001-ART')).toBeTruthy();
  });
  it('asset URLs carry the revision so replaced art is not stale', () => {
    expect(assetUrl('assets/x.png', '/', '2')).toBe('/art/assets/x.png?r=2');
    expect(assetUrl('assets/x.png', '/', '0')).toBe('/art/assets/x.png');
  });
  it('pack wrapper variants are stable per pack and always from the configured list', () => {
    const def = packDefinitions[0];
    expect(wrapperFor(def)).toBe('FM-PACK-001');
    const a = wrapperFor(def, 'pack-abc');
    expect(wrapperFor(def, 'pack-abc')).toBe(a);
    expect(def.wrapperAssetIds).toContain(a);
  });
});
