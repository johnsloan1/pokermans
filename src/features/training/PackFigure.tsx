import type { ReactNode } from 'react';
import type { Decoration, FigureText, PackItem, Shape, TrainingPack } from '../../domain/training/types';

function shapeEl(s: Shape, props: Record<string, unknown>, key?: string | number): ReactNode {
  switch (s.kind) {
    case 'rect': return <rect key={key} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} {...props} />;
    case 'ellipse': return <ellipse key={key} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} transform={s.rotate ? `rotate(${s.rotate} ${s.cx} ${s.cy})` : undefined} {...props} />;
    case 'path': return s.line
      ? <path key={key} d={s.d} fill="none" strokeWidth={s.line} strokeLinecap="round" {...props} />
      : <path key={key} d={s.d} {...props} />;
  }
}

const deco = (d: Decoration, i: number) => shapeEl(d.shape, { fill: d.fill ?? 'none', stroke: d.stroke, strokeWidth: d.strokeWidth ?? 1.5, strokeDasharray: d.dash, pointerEvents: 'none' }, i);
const text = (t: FigureText, i: number) => (
  <text key={i} x={t.x} y={t.y} fontSize={t.size ?? 12} textAnchor={t.anchor ?? 'start'} fontWeight={t.weight} fill={t.fill ?? '#2b2340'} pointerEvents="none">{t.text}</text>
);

export type Mark = 'right' | 'wrong' | 'answer';

/**
 * Draws a pack's picture. Items can be clicked (onPick) and marked. Labels that
 * would give an answer away (FigureText.label) show only when showLabels is on.
 */
export function PackFigure({ pack, highlight, onPick, marks = {}, showLabels = true, selected, className, title }: {
  pack: TrainingPack;
  highlight?: string | null;
  onPick?: (key: string) => void;
  marks?: Record<string, Mark>;
  showLabels?: boolean;
  selected?: string | null;
  className?: string;
  title?: string;
}) {
  const f = pack.figure;
  const itemEl = (it: PackItem, n: number) => {
    const isLine = it.region.every((r) => r.kind === 'path' && r.line);
    const mark = marks[it.key];
    const cls = ['tg-item', highlight === it.key ? 'tg-hi' : '', selected === it.key ? 'tg-sel' : '', mark ? `tg-${mark}` : '', onPick ? 'tg-click' : ''].filter(Boolean).join(' ');
    const base = isLine
      ? { stroke: it.stroke ?? '#888', pointerEvents: 'stroke' }
      : { fill: it.fill ?? '#eee', stroke: it.stroke ?? '#6d6480', strokeWidth: 1.5 };
    return (
      <g
        key={it.key}
        className={cls}
        role={onPick ? 'button' : undefined}
        tabIndex={onPick ? 0 : undefined}
        aria-label={onPick ? (showLabels ? it.label : `Part ${n + 1}`) : undefined}
        onClick={onPick ? (e) => { e.stopPropagation(); onPick(it.key); } : undefined}
        onKeyDown={onPick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(it.key); } } : undefined}
      >
        {it.region.map((r, i) => shapeEl(r, { ...base, className: 'tg-shape' }, i))}
        {it.detail?.map(deco)}
        {it.tag && (showLabels || !it.tag.label) && text(it.tag, -1)}
      </g>
    );
  };
  return (
    <svg className={`tg-figure ${className ?? ''}`} viewBox={f.viewBox.join(' ')} role="img" aria-label={title ?? pack.title}>
      {f.background?.map(deco)}
      {pack.items.map(itemEl)}
      {f.foreground?.map(deco)}
      {f.texts?.filter((t) => showLabels || !t.label).map(text)}
    </svg>
  );
}
