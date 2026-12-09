import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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

const deco = (d: Decoration, i: number) => shapeEl(d.shape, { fill: d.fill ?? 'none', stroke: d.stroke, strokeWidth: d.strokeWidth ?? 1.5, strokeDasharray: d.dash, pointerEvents: 'none', vectorEffect: 'non-scaling-stroke' }, i);
/** scale < 1 when zoomed in: labels grow a little with zoom, not the full amount. */
const text = (t: FigureText, i: number, scale = 1) => (
  <text key={i} x={t.x} y={t.y} fontSize={(t.size ?? 12) * scale} textAnchor={t.anchor ?? 'start'} fontWeight={t.weight} fill={t.fill ?? '#2b2340'} pointerEvents="none">{t.text}</text>
);

export type Mark = 'right' | 'wrong' | 'answer';

type View = [number, number, number, number];
const MAX_ZOOM = 8;

/**
 * Zoom and pan by changing the viewBox: pinch (touch or trackpad), ctrl/cmd +
 * scroll, or the + / − buttons; drag to move around once zoomed. A drag never
 * counts as a click on the picture.
 */
function useZoom(base: View, enabled: boolean) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(base);
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; view: View; mid: { x: number; y: number } } | null>(null);
  const drag = useRef<{ x: number; y: number; view: View } | null>(null);
  const moved = useRef(false);

  const clamp = (v: View): View => {
    const w = Math.min(base[2], Math.max(base[2] / MAX_ZOOM, v[2]));
    const h = (w / base[2]) * base[3];
    const x = Math.min(base[0] + base[2] - w, Math.max(base[0], v[0]));
    const y = Math.min(base[1] + base[3] - h, Math.max(base[1], v[1]));
    return [x, y, w, h];
  };
  /** Client point to picture coordinates for a given view. */
  const toSvg = (cx: number, cy: number, v: View) => {
    const svg = svgRef.current!;
    const r = svg.getBoundingClientRect();
    // preserveAspectRatio "xMidYMid meet": one scale, centred.
    const k = Math.min(r.width / v[2], r.height / v[3]);
    const ox = (r.width - v[2] * k) / 2, oy = (r.height - v[3] * k) / 2;
    return { x: v[0] + (cx - r.left - ox) / k, y: v[1] + (cy - r.top - oy) / k, k };
  };
  const zoomAbout = (v: View, p: { x: number; y: number }, factor: number): View => {
    const w = Math.min(base[2], Math.max(base[2] / MAX_ZOOM, v[2] / factor));
    const f = w / v[2];
    return clamp([p.x - (p.x - v[0]) * f, p.y - (p.y - v[1]) * f, w, v[3] * f]);
  };
  // Keep the ref current at once: several wheel events can land before React re-renders.
  const set = (v: View) => { viewRef.current = v; setView(v); };
  const zoomBy = (factor: number) => { const v = viewRef.current; set(zoomAbout(v, { x: v[0] + v[2] / 2, y: v[1] + v[3] / 2 }, factor)); };

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !enabled) return;
    // Trackpad pinch arrives as ctrl + wheel (Chrome, Firefox, Edge); also ctrl/cmd + scroll.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const v = viewRef.current;
      set(zoomAbout(v, toSvg(e.clientX, e.clientY, v), Math.exp(-e.deltaY * 0.01)));
    };
    // Safari (Mac trackpad, iPhone, iPad) sends its own gesture events for pinch.
    let start: { view: View; p: { x: number; y: number } } | null = null;
    const onGestureStart = (e: Event) => { e.preventDefault(); const g = e as unknown as { clientX: number; clientY: number }; const v = viewRef.current; start = { view: v, p: toSvg(g.clientX, g.clientY, v) }; };
    const onGestureChange = (e: Event) => { e.preventDefault(); if (start) set(zoomAbout(start.view, start.p, (e as unknown as { scale: number }).scale)); };
    const onGestureEnd = (e: Event) => { e.preventDefault(); start = null; };
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('gesturestart', onGestureStart);
    svg.addEventListener('gesturechange', onGestureChange);
    svg.addEventListener('gestureend', onGestureEnd);
    return () => {
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('gesturestart', onGestureStart);
      svg.removeEventListener('gesturechange', onGestureChange);
      svg.removeEventListener('gestureend', onGestureEnd);
    };
  }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomed = view[2] < base[2] - 0.01;
  const handlers = enabled ? {
    onPointerDown: (e: React.PointerEvent) => {
      if (pointers.current.size === 0) moved.current = false;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        const v = viewRef.current;
        pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, view: v, mid: toSvg((a.x + b.x) / 2, (a.y + b.y) / 2, v) };
        drag.current = null;
      } else if (pointers.current.size === 1) drag.current = { x: e.clientX, y: e.clientY, view: viewRef.current };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.current && pointers.current.size >= 2) {
        const [a, b] = [...pointers.current.values()];
        moved.current = true;
        set(zoomAbout(pinch.current.view, pinch.current.mid, Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist));
      } else if (drag.current && drag.current.view[2] < base[2] - 0.01) {
        const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
        if (!moved.current && Math.hypot(dx, dy) < 6) return;
        moved.current = true;
        const k = toSvg(0, 0, drag.current.view).k;
        const v = drag.current.view;
        set(clamp([v[0] - dx / k, v[1] - dy / k, v[2], v[3]]));
      }
    },
    onPointerUp: (e: React.PointerEvent) => {
      pointers.current.delete(e.pointerId);
      if (pointers.current.size < 2) pinch.current = null;
      if (pointers.current.size === 0) drag.current = null;
    },
    onPointerCancel: (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); pinch.current = null; drag.current = null; },
    // A drag or pinch is not a click.
    onClickCapture: (e: React.MouseEvent) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } },
  } : {};
  return { svgRef, view, zoomed, zoomBy, reset: () => set(base), handlers, atMax: view[2] <= base[2] / MAX_ZOOM + 0.01 };
}

/**
 * Draws a pack's picture. Items can be clicked (onPick) and marked. Labels that
 * would give an answer away (FigureText.label) show only when showLabels is on.
 */
/**
 * A label bubble pointing at an item: placed in the wrapper over the item's
 * centre (below it when near the top), kept inside the picture's width, and
 * moved along with zoom and pan. Clicks pass through it.
 */
function Bubble({ text, itemKey, svgRef, wrapRef, view }: {
  text: string; itemKey: string;
  svgRef: React.RefObject<SVGSVGElement | null>; wrapRef: React.RefObject<HTMLDivElement | null>; view: View;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  useLayoutEffect(() => {
    const el = ref.current, svg = svgRef.current, wrap = wrapRef.current;
    const g = svg?.querySelector(`[data-key="${CSS.escape(itemKey)}"]`);
    if (!el || !svg || !wrap || !g) return;
    const b = g.getBoundingClientRect(), s = svg.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    // The visible part of the item (it may be partly off screen when zoomed).
    const l = Math.max(b.left, s.left), r = Math.min(b.right, s.right);
    const t = Math.max(b.top, s.top), btm = Math.min(b.bottom, s.bottom);
    if (l >= r || t >= btm) { el.style.visibility = 'hidden'; return; }
    el.style.visibility = '';
    const cx = (l + r) / 2, cy = (t + btm) / 2;
    const below = cy - s.top < el.offsetHeight + 14;
    el.classList.toggle('tg-bubble-below', below);
    el.style.top = `${cy - w.top}px`;
    const half = el.offsetWidth / 2;
    const left = Math.min(s.right - w.left - half - 4, Math.max(s.left - w.left + half + 4, cx - w.left));
    el.style.left = `${left}px`;
    el.style.setProperty('--tail', `${cx - w.left - left}px`);
  });
  return <div ref={ref} className="tg-bubble" role="status" aria-live="polite" data-view={view.join(',')}>{text}</div>;
}

export function PackFigure({ pack, highlight, onPick, marks = {}, showLabels = true, selected, className, title, zoomable = true, popup }: {
  pack: TrainingPack;
  highlight?: string | null;
  onPick?: (key: string) => void;
  marks?: Record<string, Mark>;
  showLabels?: boolean;
  selected?: string | null;
  className?: string;
  title?: string;
  /** Pinch / buttons to zoom (off for small previews). */
  zoomable?: boolean;
  /** Text for a bubble pointing at the selected item (zoomable pictures only). */
  popup?: string | null;
}) {
  const f = pack.figure;
  const z = useZoom(f.viewBox, zoomable);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ts = Math.pow(z.view[2] / f.viewBox[2], 0.6);
  const itemEl = (it: PackItem, n: number) => {
    const mark = marks[it.key];
    const cls = ['tg-item', highlight === it.key ? 'tg-hi' : '', selected === it.key ? 'tg-sel' : '', mark ? `tg-${mark}` : '', onPick ? 'tg-click' : ''].filter(Boolean).join(' ');
    return (
      <g
        key={it.key}
        data-key={it.key}
        className={cls}
        role={onPick ? 'button' : undefined}
        tabIndex={onPick ? 0 : undefined}
        aria-label={onPick ? (showLabels ? it.label : `Part ${n + 1}`) : undefined}
        onClick={onPick ? (e) => { e.stopPropagation(); onPick(it.key); } : undefined}
        onKeyDown={onPick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(it.key); } } : undefined}
      >
        {it.region.map((r, i) => (r.kind === 'path' && r.line
          // Thick lines (membranes, folds): the line is the part; hover and marks change only its colour.
          ? shapeEl(r, { stroke: it.stroke ?? '#888', pointerEvents: 'stroke', className: 'tg-line' }, i)
          : shapeEl(r, { fill: it.fill ?? '#eee', stroke: it.stroke ?? '#6d6480', strokeWidth: 1.5, className: 'tg-shape', vectorEffect: 'non-scaling-stroke' }, i)))}
        {it.detail?.map(deco)}
        {it.tag && (showLabels || !it.tag.label) && text({ ...it.tag, y: it.tag.y - ((it.tag.size ?? 12) * (1 - ts)) / 3 }, -1, ts)}
      </g>
    );
  };
  const svg = (
    <svg
      ref={z.svgRef}
      className={`tg-figure ${z.zoomed ? 'tg-zoomed' : ''} ${zoomable ? 'tg-zoomable' : ''} ${className ?? ''}`}
      viewBox={z.view.join(' ')}
      role="img"
      aria-label={title ?? pack.title}
      {...z.handlers}
    >
      {f.background?.map(deco)}
      {pack.items.map(itemEl)}
      {f.foreground?.map(deco)}
      {f.texts?.filter((t) => showLabels || !t.label).map((t, i) => text(t, i, ts))}
    </svg>
  );
  if (!zoomable) return svg;
  return (
    <div className="tg-wrap" ref={wrapRef}>
      <div className="tg-zoom" role="group" aria-label="Zoom">
        <span className="small muted">{z.zoomed ? 'Drag to move around.' : 'Pinch or use + to zoom.'}</span>
        <button type="button" className="btn" aria-label="Zoom in" disabled={z.atMax} onClick={() => z.zoomBy(1.6)}>+</button>
        <button type="button" className="btn" aria-label="Zoom out" disabled={!z.zoomed} onClick={() => z.zoomBy(1 / 1.6)}>−</button>
        <button type="button" className="btn" disabled={!z.zoomed} onClick={z.reset}>Reset</button>
      </div>
      {svg}
      {popup && selected && <Bubble text={popup} itemKey={selected} svgRef={z.svgRef} wrapRef={wrapRef} view={z.view} />}
    </div>
  );
}
