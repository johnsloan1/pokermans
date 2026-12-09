import type { Decoration, FigureText, PackFigure, PackItem, Shape } from '../types';

/** One thing on a timeline: an event (a dot) or a period (one or more bands). */
export interface TimelineEntry {
  key: string;
  label: string;
  aliases?: string[];
  /** Position as a (fractional) year. */
  at: number;
  /** Periods: [from, to] years (a period can come back, like Spain's two times). */
  spans?: [number, number][];
  fill?: string;
  facts?: Record<string, string>;
  blurb?: string;
}

const LEFT = 40, RIGHT = 960, BOX_H = 30, ROW = 40;

/**
 * Lays out a timeline: an axis with tick labels, periods as bands on the axis,
 * events as dots, and each entry's name in a box above or below, joined by a line.
 * Boxes are stacked so they never overlap. Clicking the box, band or dot counts.
 */
export function timeline(entries: TimelineEntry[], opts: { from: number; to: number; ticks: { at: number; text: string }[]; title?: string; colors?: string[] }): { figure: PackFigure; items: PackItem[] } {
  const X = (y: number) => LEFT + ((y - opts.from) / (opts.to - opts.from)) * (RIGHT - LEFT);
  const levels: [number, number][][] = [];
  const placed = entries.map((e, i) => {
    const w = Math.max(70, e.label.length * 7.6 + 18);
    const center = e.spans ? X((e.spans[0][0] + e.spans[0][1]) / 2) : X(e.at);
    const x = Math.min(RIGHT + 30 - w, Math.max(10, center - w / 2));
    let lvl = 0;
    for (;; lvl++) {
      levels[lvl] ??= [];
      if (levels[lvl].every(([a, b]) => x + w + 6 < a || x > b + 6)) { levels[lvl].push([x, x + w]); break; }
    }
    return { e, i, w, x, center, lvl };
  });
  const above = Math.ceil(levels.length / 2);
  const AXIS = 40 + above * ROW + 30;
  const boxY = (lvl: number) => (lvl % 2 === 0 ? AXIS - 50 - (lvl / 2) * ROW - BOX_H : AXIS + 50 + ((lvl - 1) / 2) * ROW);
  const H = AXIS + 50 + Math.ceil((levels.length - 1) / 2) * ROW + BOX_H + 20;
  const palette = opts.colors ?? ['#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff', '#fdffb6', '#a0c4ff', '#ffadad'];

  const items: PackItem[] = placed.map(({ e, i, w, x, center, lvl }) => {
    const y = boxY(lvl);
    const fill = e.fill ?? palette[i % palette.length];
    const region: Shape[] = [{ kind: 'rect', x, y, w, h: BOX_H, rx: 6 }];
    if (e.spans) for (const [a, b] of e.spans) region.push({ kind: 'rect', x: X(a), y: AXIS - 12, w: Math.max(4, X(b) - X(a)), h: 24, rx: 2 });
    else region.push({ kind: 'ellipse', cx: center, cy: AXIS, rx: 8, ry: 8 });
    const toY = y < AXIS ? y + BOX_H : y;
    const detail: Decoration[] = [{ shape: { kind: 'path', d: `M${x + w / 2},${toY} L${center},${y < AXIS ? AXIS - 12 : AXIS + 12}` }, stroke: '#8a7f99', strokeWidth: 1.2 }];
    const tag: FigureText = { x: x + w / 2, y: y + 20, text: e.label, size: 13, anchor: 'middle', weight: 600, label: true };
    return { key: e.key, label: e.label, aliases: e.aliases, fill, region, detail, tag, facts: e.facts, blurb: e.blurb };
  });

  const background: Decoration[] = [{ shape: { kind: 'rect', x: LEFT - 10, y: AXIS - 2, w: RIGHT - LEFT + 20, h: 4, rx: 2 }, fill: '#6d6480' }];
  const texts: FigureText[] = opts.ticks.map((t) => ({ x: X(t.at), y: AXIS + 30, text: t.text, size: 12, anchor: 'middle', fill: '#5d5470' }));
  for (const t of opts.ticks) background.push({ shape: { kind: 'rect', x: X(t.at) - 1, y: AXIS - 16, w: 2, h: 32 }, fill: '#a59cb5' });
  if (opts.title) texts.push({ x: LEFT - 10, y: 24, text: opts.title, size: 15, weight: 700 });
  // Tick labels sit just under the axis; lower boxes start below them.
  return { figure: { viewBox: [0, 0, 1000, H], background, texts }, items };
}

/** Fractional year for a date. */
export const dateAt = (y: number, m: number, d: number) => y + (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / (365 * 864e5);
