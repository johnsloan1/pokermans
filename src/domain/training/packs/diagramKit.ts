import type { Decoration, FigureText, PackItem, Shape } from '../types';

/** A closed ellipse as a path (for ring-shaped clickable lines). */
export const ring = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 ${-rx * 2},0`;

/** The top half of a ring (r1 = inner radius, 0 for a half disc). */
export const halfRing = (cx: number, cy: number, r1: number, r2: number) => r1 > 0
  ? `M${cx - r2},${cy} A${r2},${r2} 0 0 1 ${cx + r2},${cy} L${cx + r1},${cy} A${r1},${r1} 0 0 0 ${cx - r1},${cy} Z`
  : `M${cx - r2},${cy} A${r2},${r2} 0 0 1 ${cx + r2},${cy} Z`;

/** A filled arrowhead with its tip at (x, y), pointing along (dx, dy). */
export function head(x: number, y: number, dx: number, dy: number, fill: string, size = 18): Decoration {
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  const bx = x - ux * size, by = y - uy * size, w = size * 0.6;
  return { shape: { kind: 'path', d: `M${x},${y} L${bx - uy * w},${by + ux * w} L${bx + uy * w},${by - ux * w} Z` }, fill };
}

/** A straight arrow decoration from a to b, shortened by `gap` at both ends. */
export function arrowDeco(a: [number, number], b: [number, number], color = '#6d6480', gap = 0, width = 2.5): Decoration[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
  const s: [number, number] = [a[0] + ux * gap, a[1] + uy * gap], e: [number, number] = [b[0] - ux * gap, b[1] - uy * gap];
  return [
    { shape: { kind: 'path', d: `M${s[0]},${s[1]} L${e[0] - ux * 10},${e[1] - uy * 10}` }, stroke: color, strokeWidth: width },
    head(e[0], e[1], dx, dy, color, 13),
  ];
}

/** A clickable arrow (a process in a cycle): a thick line plus its arrowhead. */
export function arrowItem(key: string, label: string, d: string | string[], tips: [number, number, number, number][], color: string, extra: Partial<PackItem> = {}): PackItem {
  return {
    key, label, stroke: color,
    region: (Array.isArray(d) ? d : [d]).map((x): Shape => ({ kind: 'path', d: x, line: 12 })),
    detail: tips.map(([x, y, dx, dy]) => head(x, y, dx, dy, color, 26)),
    ...extra,
  };
}

/** Moves every "x,y" pair in a path (write paths with M/L/Q/C and x,y pairs only). */
export const shift = (d: string, dx: number, dy: number) => d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${+x + dx},${+y + dy}`);
export function moveShape(s: Shape, dx: number, dy: number): Shape {
  if (s.kind === 'rect') return { ...s, x: s.x + dx, y: s.y + dy };
  if (s.kind === 'ellipse') return { ...s, cx: s.cx + dx, cy: s.cy + dy };
  return { ...s, d: shift(s.d, dx, dy) };
}
export const moveText = (t: FigureText, dx: number, dy: number): FigureText => ({ ...t, x: t.x + dx, y: t.y + dy });

/** A name tag (hidden when labels are off). */
export const tag = (x: number, y: number, text: string, size = 14, anchor: FigureText['anchor'] = 'middle'): FigureText => ({ x, y, text, size, anchor, weight: 600, label: true });

/** "What it does" questions ask from each item's blurb. */
export function withJobs<T extends PackItem>(items: T[]): T[] {
  for (const it of items) if (it.blurb && !it.facts?.job) it.facts = { ...it.facts, job: it.blurb };
  return items;
}
