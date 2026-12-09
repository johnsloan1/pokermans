import type { Decoration, PackFigure, PackItem } from '../types';
import { TX, type TxPoint } from './texasMap';

export type RegionKey = 'MB' | 'GP' | 'NC' | 'CP';
export const REGION_NAME: Record<RegionKey, string> = { MB: 'Mountains and Basins', GP: 'Great Plains', NC: 'North Central Plains', CP: 'Coastal Plains' };
export const REGION_FILL: Record<RegionKey, string> = { MB: '#ecc9a2', GP: '#f3e29f', NC: '#c9e3a9', CP: '#e8c4d8' };
export const REGION_NAMES = Object.values(REGION_NAME);

export const pt = (k: TxPoint) => TX.points[k] as readonly [number, number];

/** The state with its regions shown faintly (not clickable). */
export function baseFigure(opts: { rivers?: boolean; strongRegions?: boolean } = {}): PackFigure {
  const background: Decoration[] = [
    { shape: { kind: 'path', d: TX.outline }, fill: '#fffdf5', stroke: '#6d6480', strokeWidth: 2 },
    ...(Object.keys(TX.regions) as RegionKey[]).map((r) => ({ shape: { kind: 'path' as const, d: TX.regions[r].d }, fill: REGION_FILL[r], stroke: '#a59cb5', strokeWidth: 1, ...(opts.strongRegions ? {} : { dash: '4 3' }) })),
  ];
  if (opts.rivers) for (const d of Object.values(TX.rivers)) background.push({ shape: { kind: 'path', d }, stroke: '#7fb3d9', strokeWidth: 2 });
  return {
    viewBox: [0, 0, TX.W, TX.H],
    background,
    texts: [
      { x: 790, y: 905, text: 'Gulf of Mexico', size: 17, fill: '#4f7fa8', weight: 600 },
      { x: 240, y: 720, text: 'MEXICO', size: 18, fill: '#8a7f99', weight: 600 },
      { x: 150, y: 260, text: 'NEW MEXICO', size: 16, fill: '#8a7f99', weight: 600, anchor: 'middle' },
      { x: 760, y: 130, text: 'OKLAHOMA', size: 16, fill: '#8a7f99', weight: 600, anchor: 'middle' },
      { x: 990, y: 470, text: 'LOUISIANA', size: 14, fill: '#8a7f99', weight: 600, anchor: 'end' },
    ],
  };
}

/** A clickable dot with its name beside it (the name hides when it would give the answer away). */
export function pin(key: string, at: TxPoint, label: string, fill: string, extra: Partial<PackItem> = {}, r = 9, side?: 'left' | 'right' | 'above' | 'below'): PackItem {
  const [x, y] = pt(at);
  const where = side ?? (x < TX.W - 170 ? 'right' : 'left');
  const tag = where === 'right' ? { x: x + r + 4, y: y + 5, anchor: 'start' as const }
    : where === 'left' ? { x: x - r - 4, y: y + 5, anchor: 'end' as const }
    : where === 'above' ? { x, y: y - r - 5, anchor: 'middle' as const }
    : { x, y: y + r + 15, anchor: 'middle' as const };
  return {
    key, label, fill, stroke: '#ffffff',
    region: [{ kind: 'ellipse', cx: x, cy: y, rx: r, ry: r }],
    tag: { ...tag, text: label, size: 15, weight: 600, label: true },
    ...extra,
  };
}
