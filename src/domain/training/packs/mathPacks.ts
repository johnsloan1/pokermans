import type { Decoration, FigureText, PackBody, PackItem, Shape } from '../types';
import { ring, tag, withJobs } from './diagramKit';

const fmt = (n: number) => (Object.is(n, -0) ? 0 : n).toString();
const gridLines = (x0: number, y0: number, n: number, u: number, color = '#e3dcef'): Decoration[] =>
  Array.from({ length: n + 1 }, (_, i) => [
    { shape: { kind: 'path' as const, d: `M${x0 + i * u},${y0} L${x0 + i * u},${y0 + n * u}` }, stroke: color, strokeWidth: 1 },
    { shape: { kind: 'path' as const, d: `M${x0},${y0 + i * u} L${x0 + n * u},${y0 + i * u}` }, stroke: color, strokeWidth: 1 },
  ]).flat();
const dot = (cx: number, cy: number, r = 9): Shape => ({ kind: 'ellipse', cx, cy, rx: r, ry: r });
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

// ---------- The coordinate plane ----------
const O = 300, U = 50;
const PX = (x: number) => O + x * U, PY = (y: number) => O - y * U;
const QUAD = ['Quadrant I', 'Quadrant II', 'Quadrant III', 'Quadrant IV'];
const quadOf = (x: number, y: number) => (x === 0 || y === 0 ? 'On an axis' : x > 0 ? (y > 0 ? QUAD[0] : QUAD[3]) : y > 0 ? QUAD[1] : QUAD[2]);
const POINTS: [number, number][] = [[3, 2], [-4, 1], [-2, -3], [4, -4], [0, 3], [1, -2], [-3, 4], [2, -5], [-1, -1], [4, 0], [-5, -2], [5, 4]];
const PARTS = ['q1', 'q2', 'q3', 'q4', 'x-axis', 'y-axis', 'origin'];
export const coordinatePlane: PackBody = {
  figure: {
    viewBox: [0, 0, 600, 600],
    background: gridLines(50, 50, 10, U),
    texts: [
      ...[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].map((v): FigureText => ({ x: PX(v), y: O + 18, text: fmt(v), size: 11, anchor: 'middle', fill: '#6d6480' })),
      ...[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].map((v): FigureText => ({ x: O - 8, y: PY(v) + 4, text: fmt(v), size: 11, anchor: 'end', fill: '#6d6480' })),
      { x: 575, y: O - 8, text: 'x', size: 14, weight: 700, anchor: 'middle' }, { x: O + 10, y: 34, text: 'y', size: 14, weight: 700 },
    ],
  },
  items: [
    { key: 'q1', label: 'Quadrant I', aliases: ['1', 'I', 'First quadrant', 'Quadrant 1'], region: [{ kind: 'rect', x: O, y: 50, w: 250, h: 250 }], fill: 'rgba(255,214,165,0.25)', tag: tag(540, 75, 'Quadrant I', 13, 'end'), blurb: 'Top right: x is positive and y is positive.' },
    { key: 'q2', label: 'Quadrant II', aliases: ['2', 'II', 'Second quadrant', 'Quadrant 2'], region: [{ kind: 'rect', x: 50, y: 50, w: 250, h: 250 }], fill: 'rgba(202,255,191,0.25)', tag: tag(60, 75, 'Quadrant II', 13, 'start'), blurb: 'Top left: x is negative and y is positive.' },
    { key: 'q3', label: 'Quadrant III', aliases: ['3', 'III', 'Third quadrant', 'Quadrant 3'], region: [{ kind: 'rect', x: 50, y: O, w: 250, h: 250 }], fill: 'rgba(155,246,255,0.18)', tag: tag(60, 538, 'Quadrant III', 13, 'start'), blurb: 'Bottom left: x is negative and y is negative.' },
    { key: 'q4', label: 'Quadrant IV', aliases: ['4', 'IV', 'Fourth quadrant', 'Quadrant 4'], region: [{ kind: 'rect', x: O, y: O, w: 250, h: 250 }], fill: 'rgba(255,198,255,0.2)', tag: tag(540, 538, 'Quadrant IV', 13, 'end'), blurb: 'Bottom right: x is positive and y is negative.' },
    { key: 'x-axis', label: 'x-axis', aliases: ['x axis', 'The x-axis', 'Horizontal axis'], region: [{ kind: 'path', d: `M40,${O} L560,${O}`, line: 7 }], stroke: '#4a3f5c', blurb: 'The horizontal number line. Points on it have a y-coordinate of 0.' },
    { key: 'y-axis', label: 'y-axis', aliases: ['y axis', 'The y-axis', 'Vertical axis'], region: [{ kind: 'path', d: `M${O},40 L${O},560`, line: 7 }], stroke: '#4a3f5c', blurb: 'The vertical number line. Points on it have an x-coordinate of 0.' },
    { key: 'origin', label: 'Origin', aliases: ['The origin', '(0, 0)'], region: [dot(O, O, 16)], fill: 'rgba(74,63,92,0.15)', detail: [{ shape: dot(O, O, 7), fill: '#4a3f5c' }], blurb: 'Where the axes cross: the point (0, 0).' },
    ...POINTS.map(([x, y], i): PackItem => ({
      key: `p${i}`, label: `Point ${LETTERS[i]}`, aliases: [LETTERS[i]], fill: 'rgba(229,57,53,0.1)', stroke: 'rgba(229,57,53,0.25)', region: [dot(PX(x), PY(y), 20)],
      detail: [{ shape: dot(PX(x), PY(y), 8), fill: '#e53935', stroke: '#ffffff' }],
      tag: { x: PX(x) + 11, y: PY(y) - 8, text: LETTERS[i], size: 15, weight: 700, fill: '#b71c1c' },
      facts: { coords: `(${x}, ${y})`, x: fmt(x), y: fmt(y), quadrant: quadOf(x, y) },
      blurb: `Point ${LETTERS[i]} is at (${x}, ${y}): ${x === 0 ? 'no steps' : `${Math.abs(x)} ${x > 0 ? 'right' : 'left'}`}, then ${y === 0 ? 'no steps' : `${Math.abs(y)} ${y > 0 ? 'up' : 'down'}`}.`,
    })),
  ],
  templates: [
    { id: 'plot', title: 'Find the point', kind: 'locate', prompt: 'Click the point at {facts.coords}.', default: true },
    { id: 'coords', title: 'Name the coordinates', kind: 'fact', fact: 'coords', math: true, highlight: true, prompt: 'What are the coordinates of the highlighted point? (Write them like (x, y).)', default: true },
    { id: 'x', title: 'x-coordinate', kind: 'fact', fact: 'x', math: true, highlight: true, prompt: 'What is the x-coordinate of the highlighted point?' },
    { id: 'y', title: 'y-coordinate', kind: 'fact', fact: 'y', math: true, highlight: true, prompt: 'What is the y-coordinate of the highlighted point?' },
    { id: 'quadrant', title: 'Which quadrant', kind: 'fact', fact: 'quadrant', choices: [...QUAD, 'On an axis'], highlight: true, prompt: 'Where is the highlighted point?' },
    { id: 'parts', title: 'Parts of the plane', kind: 'locate', prompt: 'Click the {label}.', keys: PARTS },
    { id: 'name-parts', title: 'Name the part', kind: 'name', prompt: 'What is the highlighted part of the coordinate plane called?', highlight: true, keys: PARTS },
  ],
  factNames: { coords: 'Coordinates', x: 'x', y: 'y', quadrant: 'Where' },
};

// ---------- The number line ----------
const NX = (v: number) => 80 + (v + 3) * 140, NY = 120;
const mixed = (v: number) => {
  const s = v < 0 ? '-' : '', a = Math.abs(v), w = Math.floor(a), q = Math.round((a - w) * 4);
  const f = q === 0 ? '' : q === 2 ? '1/2' : `${q}/4`;
  return s + (w && f ? `${w} ${f}` : w ? String(w) : f || '0');
};
const NVALS = [-2.75, -2.25, -1.5, -0.75, -0.25, 0.5, 1.25, 1.75, 2.5, 3];
export const numberLine: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 200],
    background: [
      { shape: { kind: 'path', d: `M50,${NY} L950,${NY}` }, stroke: '#4a3f5c', strokeWidth: 3 },
      { shape: { kind: 'path', d: `M50,${NY} L64,${NY - 8} L64,${NY + 8} Z M950,${NY} L936,${NY - 8} L936,${NY + 8} Z` }, fill: '#4a3f5c' },
      ...Array.from({ length: 25 }, (_, i) => -3 + i * 0.25).map((v) => ({ shape: { kind: 'path' as const, d: `M${NX(v)},${NY - (Number.isInteger(v) ? 14 : 7)} L${NX(v)},${NY + (Number.isInteger(v) ? 14 : 7)}` }, stroke: '#4a3f5c', strokeWidth: Number.isInteger(v) ? 2 : 1 })),
    ],
    texts: [-3, -2, -1, 0, 1, 2, 3].map((v): FigureText => ({ x: NX(v), y: NY + 36, text: fmt(v), size: 16, anchor: 'middle', weight: 600 })),
  },
  items: NVALS.map((v, i): PackItem => ({
    key: `n${i}`, label: `Point ${LETTERS[i]}`, aliases: [LETTERS[i]], fill: 'rgba(30,136,229,0.1)', stroke: 'rgba(30,136,229,0.25)', region: [dot(NX(v), NY, 17)],
    detail: [{ shape: dot(NX(v), NY, 9), fill: '#1e88e5', stroke: '#ffffff' }],
    tag: { x: NX(v), y: NY - 26, text: LETTERS[i], size: 16, weight: 700, anchor: 'middle', fill: '#0d47a1' },
    facts: { value: fmt(v), fraction: mixed(v), abs: fmt(Math.abs(v)), opposite: fmt(-v) },
    blurb: `Point ${LETTERS[i]} is at ${fmt(v)}${Number.isInteger(v) ? '' : ` (${mixed(v)})`}. Each small tick is 1/4.`,
  })),
  templates: [
    { id: 'find-decimal', title: 'Find the decimal', kind: 'locate', prompt: 'Click the point at {facts.value} on the number line.', default: true },
    { id: 'find-fraction', title: 'Find the fraction', kind: 'locate', prompt: 'Click the point at {facts.fraction} on the number line.' },
    { id: 'value', title: 'Read the point', kind: 'fact', fact: 'value', math: true, highlight: true, prompt: 'What number is at the highlighted point? (A decimal or a fraction is fine.)', default: true },
    { id: 'abs', title: 'Absolute value', kind: 'fact', fact: 'abs', math: true, highlight: true, prompt: 'What is the absolute value of the number at the highlighted point?' },
    { id: 'opposite', title: 'Opposite', kind: 'fact', fact: 'opposite', math: true, highlight: true, prompt: 'What is the opposite of the number at the highlighted point?' },
  ],
  factNames: { value: 'Value', fraction: 'As a fraction', abs: 'Absolute value', opposite: 'Opposite' },
};

// ---------- Angles ----------
const ANGLES = [25, 45, 60, 90, 115, 135, 160, 180];
const typeOf = (a: number) => (a < 90 ? 'Acute' : a === 90 ? 'Right' : a < 180 ? 'Obtuse' : 'Straight');
export const angles: PackBody = {
  figure: { viewBox: [0, 0, 1000, 480] },
  items: ANGLES.map((deg, i): PackItem => {
    const ox = (i % 4) * 250, oy = Math.floor(i / 4) * 240, vx = ox + 125, vy = oy + 170, L = 105;
    const t = (deg * Math.PI) / 180, ex = vx + L * Math.cos(t), ey = vy - L * Math.sin(t);
    const ar = 30, ax = vx + ar * Math.cos(t), ay = vy - ar * Math.sin(t);
    const marker: Decoration = deg === 90
      ? { shape: { kind: 'path', d: `M${vx + 18},${vy} L${vx + 18},${vy - 18} L${vx},${vy - 18}` }, stroke: '#e65100', strokeWidth: 2 }
      : { shape: { kind: 'path', d: `M${vx + ar},${vy} A${ar},${ar} 0 0 0 ${ax},${ay}` }, stroke: '#e65100', strokeWidth: 2 };
    return {
      key: `ang${i}`, label: `Angle ${LETTERS[i]}`, aliases: [LETTERS[i]], fill: '#ffffff', stroke: '#e3dcef',
      region: [{ kind: 'rect', x: ox + 8, y: oy + 8, w: 234, h: 224, rx: 10 }],
      detail: [
        { shape: { kind: 'path', d: `M${vx},${vy} L${vx + L},${vy} M${vx},${vy} L${ex},${ey}` }, stroke: '#4a3f5c', strokeWidth: 3 },
        marker, { shape: dot(vx, vy, 4), fill: '#4a3f5c' },
      ],
      tag: { x: vx, y: oy + 215, text: `Angle ${LETTERS[i]}`, size: 15, weight: 700, anchor: 'middle' },
      facts: { measure: String(deg), type: typeOf(deg), ...(deg < 90 ? { complement: String(90 - deg) } : {}), ...(deg < 180 ? { supplement: String(180 - deg) } : {}) },
      blurb: `Angle ${LETTERS[i]} is ${deg}°, ${typeOf(deg) === 'Right' ? 'a right' : typeOf(deg) === 'Acute' ? 'an acute' : `${typeOf(deg) === 'Obtuse' ? 'an obtuse' : 'a straight'}`} angle.`,
    };
  }),
  templates: [
    { id: 'find', title: 'Find the angle', kind: 'locate', prompt: 'Click the angle that measures about {facts.measure}°.', default: true },
    { id: 'measure', title: 'Estimate the measure', kind: 'fact', fact: 'measure', tolerance: 10, highlight: true, prompt: 'About how many degrees is the highlighted angle? (Within 10° counts.)', default: true },
    { id: 'type', title: 'Kind of angle', kind: 'fact', fact: 'type', choices: ['Acute', 'Right', 'Obtuse', 'Straight'], highlight: true, prompt: 'What kind of angle is highlighted?', default: true },
    { id: 'complement', title: 'Complements', kind: 'fact', fact: 'complement', tolerance: 0, prompt: 'What is the complement of a {facts.measure}° angle?' },
    { id: 'supplement', title: 'Supplements', kind: 'fact', fact: 'supplement', tolerance: 0, prompt: 'What is the supplement of a {facts.measure}° angle?' },
  ],
  factNames: { measure: 'Degrees', type: 'Kind', complement: 'Complement', supplement: 'Supplement' },
};

// ---------- 2D shapes ----------
const poly = (n: number, cx: number, cy: number, r: number, rot = -Math.PI / 2) =>
  'M' + Array.from({ length: n }, (_, i) => `${(cx + r * Math.cos(rot + (i * 2 * Math.PI) / n)).toFixed(1)},${(cy + r * Math.sin(rot + (i * 2 * Math.PI) / n)).toFixed(1)}`).join(' L') + ' Z';
const pts = (p: [number, number][]) => 'M' + p.map(([x, y]) => `${x},${y}`).join(' L') + ' Z';
type Flat = [key: string, label: string, aliases: string[], sides: number, desc: string, d: (cx: number, cy: number) => Shape];
const FLAT: Flat[] = [
  ['triangle', 'Triangle', [], 3, 'A polygon with 3 sides.', (x, y) => ({ kind: 'path', d: poly(3, x, y + 10, 70) })],
  ['square', 'Square', [], 4, 'Four equal sides and four right angles.', (x, y) => ({ kind: 'rect', x: x - 55, y: y - 55, w: 110, h: 110 })],
  ['rectangle', 'Rectangle', [], 4, 'Four right angles, with opposite sides equal (not all four).', (x, y) => ({ kind: 'rect', x: x - 75, y: y - 42, w: 150, h: 84 })],
  ['rhombus', 'Rhombus', ['Diamond'], 4, 'Four equal sides, but its angles are not right angles.', (x, y) => ({ kind: 'path', d: pts([[x, y - 70], [x + 50, y], [x, y + 70], [x - 50, y]]) })],
  ['parallelogram', 'Parallelogram', [], 4, 'Two pairs of parallel sides, slanted, with no right angles.', (x, y) => ({ kind: 'path', d: pts([[x - 50, y - 40], [x + 80, y - 40], [x + 50, y + 40], [x - 80, y + 40]]) })],
  ['trapezoid', 'Trapezoid', ['Trapezium'], 4, 'A quadrilateral with exactly one pair of parallel sides.', (x, y) => ({ kind: 'path', d: pts([[x - 40, y - 40], [x + 40, y - 40], [x + 80, y + 40], [x - 80, y + 40]]) })],
  ['pentagon', 'Pentagon', [], 5, 'A polygon with 5 sides.', (x, y) => ({ kind: 'path', d: poly(5, x, y + 5, 68) })],
  ['hexagon', 'Hexagon', [], 6, 'A polygon with 6 sides (like a honeycomb cell).', (x, y) => ({ kind: 'path', d: poly(6, x, y, 68, 0) })],
  ['octagon', 'Octagon', [], 8, 'A polygon with 8 sides (like a stop sign).', (x, y) => ({ kind: 'path', d: poly(8, x, y, 68, Math.PI / 8) })],
  ['circle', 'Circle', [], 0, 'A round shape where every point is the same distance from the center. No sides or corners.', (x, y) => ({ kind: 'ellipse', cx: x, cy: y, rx: 65, ry: 65 })],
];
const FILLS = ['#ffd6a5', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff', '#fdffb6', '#a0c4ff', '#ffadad', '#b7e4c7', '#f1c0e8'];
export const shapes2d: PackBody = {
  figure: { viewBox: [0, 0, 1000, 440] },
  items: withJobs(FLAT.map(([key, label, aliases, sides, desc, d], i): PackItem => {
    const cx = 100 + (i % 5) * 200, cy = 100 + Math.floor(i / 5) * 220;
    return { key, label, aliases, fill: FILLS[i], stroke: '#4a3f5c', region: [d(cx, cy)], tag: tag(cx, cy + 105, label, 14), blurb: desc,
      facts: sides ? { sides: String(sides), vertices: String(sides) } : {} };
  })),
  templates: [
    { id: 'locate', title: 'Find the shape', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the shape', kind: 'name', prompt: 'What is the highlighted shape called?', highlight: true, default: true },
    { id: 'sides', title: 'Count the sides', kind: 'fact', fact: 'sides', tolerance: 0, prompt: 'How many sides does a {label} have?' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which shape is this? {facts.job}' },
  ],
  factNames: { sides: 'Sides', vertices: 'Vertices (corners)' },
};

// ---------- 3D shapes and nets ----------
type Solid = [key: string, label: string, aliases: string[], faces: number | null, edges: number | null, vertices: number | null, desc: string, region: (x: number, y: number) => Shape[], edgesD: (x: number, y: number) => string];
const SOLIDS: Solid[] = [
  ['cube', 'Cube', [], 6, 12, 8, 'Six square faces, all the same size.',
    (x, y) => [{ kind: 'path', d: pts([[x, y], [x + 20, y - 20], [x + 80, y - 20], [x + 80, y + 40], [x + 60, y + 60], [x, y + 60]]) }], (x, y) => `M${x},${y} L${x + 60},${y} L${x + 60},${y + 60} M${x + 60},${y} L${x + 80},${y - 20}`],
  ['rect-prism', 'Rectangular prism', ['Rectangular solid', 'Cuboid', 'Box'], 6, 12, 8, 'Six rectangular faces, like a shoebox.',
    (x, y) => [{ kind: 'path', d: pts([[x - 15, y + 5], [x + 5, y - 15], [x + 100, y - 15], [x + 100, y + 35], [x + 80, y + 55], [x - 15, y + 55]]) }], (x, y) => `M${x - 15},${y + 5} L${x + 80},${y + 5} L${x + 80},${y + 55} M${x + 80},${y + 5} L${x + 100},${y - 15}`],
  ['tri-prism', 'Triangular prism', [], 5, 9, 6, 'Two triangle faces joined by three rectangles.',
    (x, y) => [{ kind: 'path', d: pts([[x, y + 60], [x + 30, y], [x + 60, y - 20], [x + 90, y + 40], [x + 60, y + 60]]) }], (x, y) => `M${x + 30},${y} L${x + 60},${y + 60} M${x + 60},${y + 60} L${x + 90},${y + 40}`],
  ['sq-pyramid', 'Square pyramid', ['Pyramid'], 5, 8, 5, 'A square base and four triangles that meet at a point.',
    (x, y) => [{ kind: 'path', d: pts([[x - 5, y + 60], [x + 65, y + 60], [x + 85, y + 40], [x + 40, y - 30]]) }], (x, y) => `M${x + 40},${y - 30} L${x + 65},${y + 60}`],
  ['cylinder', 'Cylinder', [], null, null, null, 'Two circle faces joined by one curved surface, like a can.',
    (x, y) => [{ kind: 'rect', x: x, y: y - 10, w: 70, h: 70 }, { kind: 'ellipse', cx: x + 35, cy: y - 10, rx: 35, ry: 11 }, { kind: 'ellipse', cx: x + 35, cy: y + 60, rx: 35, ry: 11 }], (x, y) => `M${x},${y - 10} A35,11 0 0 0 ${x + 70},${y - 10}`],
  ['cone', 'Cone', [], null, null, null, 'One circle face and a curved surface that comes to a point.',
    (x, y) => [{ kind: 'path', d: pts([[x + 35, y - 30], [x + 70, y + 60], [x, y + 60]]) }, { kind: 'ellipse', cx: x + 35, cy: y + 60, rx: 35, ry: 11 }], () => ''],
  ['sphere', 'Sphere', ['Ball'], null, null, null, 'Perfectly round in every direction, like a ball. No faces, edges or vertices.',
    (x, y) => [{ kind: 'ellipse', cx: x + 35, cy: y + 20, rx: 45, ry: 45 }], (x, y) => `M${x - 10},${y + 20} A45,13 0 0 0 ${x + 80},${y + 20}`],
];
const sq = (x: number, y: number, s: number): Shape => ({ kind: 'rect', x, y, w: s, h: s });
type Net = [key: string, label: string, folds: string, region: (x: number, y: number) => Shape[]];
const NETS: Net[] = [
  ['net-cube', 'Net of a cube', 'Cube', (x, y) => [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]].map(([i, j]) => sq(x + i * 40, y + j * 40, 40))],
  ['net-pyramid', 'Net of a square pyramid', 'Square pyramid', (x, y) => [sq(x + 45, y + 45, 50),
    { kind: 'path', d: pts([[x + 45, y + 45], [x + 95, y + 45], [x + 70, y]]) }, { kind: 'path', d: pts([[x + 95, y + 45], [x + 95, y + 95], [x + 140, y + 70]]) },
    { kind: 'path', d: pts([[x + 45, y + 95], [x + 95, y + 95], [x + 70, y + 140]]) }, { kind: 'path', d: pts([[x + 45, y + 45], [x + 45, y + 95], [x, y + 70]]) }]],
  ['net-tri-prism', 'Net of a triangular prism', 'Triangular prism', (x, y) => [
    { kind: 'rect', x: x, y: y + 40, w: 45, h: 70 }, { kind: 'rect', x: x + 45, y: y + 40, w: 45, h: 70 }, { kind: 'rect', x: x + 90, y: y + 40, w: 45, h: 70 },
    { kind: 'path', d: pts([[x + 45, y + 40], [x + 90, y + 40], [x + 67.5, y + 1]]) }, { kind: 'path', d: pts([[x + 45, y + 110], [x + 90, y + 110], [x + 67.5, y + 149]]) }]],
  ['net-cylinder', 'Net of a cylinder', 'Cylinder', (x, y) => [{ kind: 'rect', x: x, y: y + 40, w: 140, h: 60 }, { kind: 'ellipse', cx: x + 70, cy: y + 20, rx: 20, ry: 20 }, { kind: 'ellipse', cx: x + 70, cy: y + 120, rx: 20, ry: 20 }]],
];
const SOLID_KEYS = SOLIDS.map((s) => s[0]);
export const shapes3d: PackBody = {
  figure: { viewBox: [0, 0, 1000, 560], texts: [{ x: 20, y: 290, text: 'Nets (fold them up to make a solid):', size: 13, weight: 600, fill: '#6d6480' }] },
  items: withJobs([
    ...SOLIDS.map(([key, label, aliases, faces, edges, vertices, desc, region, edgesD], i): PackItem => {
      const x = 30 + i * 140, y = 90;
      const e = edgesD(x, y);
      return { key, label, aliases, fill: FILLS[i], stroke: '#4a3f5c', region: region(x, y), detail: e ? [{ shape: { kind: 'path', d: e }, stroke: '#4a3f5c', strokeWidth: 1.5 }] : [],
        tag: tag(x + 35, y + 105, label, 13), blurb: desc,
        facts: faces !== null ? { faces: String(faces), edges: String(edges), vertices: String(vertices) } : {} };
    }),
    ...NETS.map(([key, label, folds, region], i): PackItem => {
      const x = 40 + i * 245, y = 320;
      return { key, label, fill: FILLS[i + 5], stroke: '#4a3f5c', region: region(x, y), tag: tag(x + 70, y + 175, label, 13), facts: { folds }, blurb: `Folds up into a ${folds.toLowerCase()}.` };
    }),
  ]),
  templates: [
    { id: 'locate', title: 'Find the solid', kind: 'locate', prompt: 'Click the {label}.', default: true, keys: SOLID_KEYS },
    { id: 'name', title: 'Name the solid', kind: 'name', prompt: 'What is the highlighted solid called?', highlight: true, default: true, keys: SOLID_KEYS },
    { id: 'faces', title: 'Faces', kind: 'fact', fact: 'faces', tolerance: 0, prompt: 'How many faces does a {label} have?' },
    { id: 'edges', title: 'Edges', kind: 'fact', fact: 'edges', tolerance: 0, prompt: 'How many edges does a {label} have?' },
    { id: 'vertices', title: 'Vertices', kind: 'fact', fact: 'vertices', tolerance: 0, prompt: 'How many vertices (corners) does a {label} have?' },
    { id: 'folds', title: 'What the net makes', kind: 'fact', fact: 'folds', choices: ['Cube', 'Square pyramid', 'Triangular prism', 'Cylinder'], highlight: true, prompt: 'What solid does the highlighted net fold into?', default: true },
  ],
  factNames: { faces: 'Faces', edges: 'Edges', vertices: 'Vertices', folds: 'Folds into' },
};

// ---------- Parts of a circle ----------
const CX = 320, CY = 240, R = 180;
const onC = (deg: number): [number, number] => [+(CX + R * Math.cos((deg * Math.PI) / 180)).toFixed(1), +(CY - R * Math.sin((deg * Math.PI) / 180)).toFixed(1)];
const [a1, a2, s1, s2, c1, c2, r1] = [onC(110), onC(160), onC(45), onC(85), onC(200), onC(320), onC(25)];
export const circleParts: PackBody = {
  figure: { viewBox: [0, 0, 640, 480] },
  items: withJobs([
    { key: 'sector', label: 'Sector', blurb: 'A pizza-slice shaped part of a circle, between two radii and an arc.', region: [{ kind: 'path', d: `M${CX},${CY} L${s1[0]},${s1[1]} A${R},${R} 0 0 0 ${s2[0]},${s2[1]} Z` }], fill: '#ffe0b2', stroke: '#e65100', tag: tag(372, 120, 'Sector', 13) },
    { key: 'circumference', label: 'Circumference', aliases: ['Perimeter'], blurb: 'The distance all the way around a circle (C = πd).', region: [{ kind: 'path', d: ring(CX, CY, R), line: 9 }], stroke: '#5e35b1', tag: tag(560, 400, 'Circumference', 13, 'end') },
    { key: 'arc', label: 'Arc', blurb: 'Part of the curve of a circle, between two points on it.', region: [{ kind: 'path', d: `M${a1[0]},${a1[1]} A${R},${R} 0 0 0 ${a2[0]},${a2[1]}`, line: 14 }], stroke: '#e53935', tag: tag(150, 85, 'Arc', 14, 'end') },
    { key: 'chord', label: 'Chord', blurb: 'A straight segment joining two points on the circle (it does not have to go through the center).', region: [{ kind: 'path', d: `M${c1[0]},${c1[1]} L${c2[0]},${c2[1]}`, line: 8 }], stroke: '#00897b', tag: tag(300, 350, 'Chord', 13) },
    { key: 'diameter', label: 'Diameter', blurb: 'A segment straight through the center from one side of the circle to the other: twice the radius.', region: [{ kind: 'path', d: `M${CX - R},${CY} L${CX + R},${CY}`, line: 8 }], stroke: '#1e88e5', tag: tag(200, 262, 'Diameter', 13) },
    { key: 'radius', label: 'Radius', blurb: 'A segment from the center to any point on the circle: half the diameter.', region: [{ kind: 'path', d: `M${CX},${CY} L${r1[0]},${r1[1]}`, line: 8 }], stroke: '#fb8c00', tag: tag(430, 205, 'Radius', 13) },
    { key: 'tangent', label: 'Tangent', aliases: ['Tangent line'], blurb: 'A line outside the circle that touches it at exactly one point.', region: [{ kind: 'path', d: `M170,${CY + R} L470,${CY + R}`, line: 8 }], stroke: '#6d4c41', tag: tag(480, CY + R + 5, 'Tangent', 13, 'start') },
    { key: 'center', label: 'Center', aliases: ['Centre', 'Center point'], blurb: 'The point in the middle, the same distance from every point on the circle.', region: [dot(CX, CY, 14)], fill: 'rgba(33,33,33,0.12)', detail: [{ shape: dot(CX, CY, 7), fill: '#212121' }], tag: tag(CX, CY + 28, 'Center', 13) },
  ]),
  templates: [
    { id: 'locate', title: 'Find the part', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the part', kind: 'name', prompt: 'What is the highlighted part of the circle called?', highlight: true, default: true },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which part of a circle is this? {facts.job}' },
  ],
};

// ---------- Transformations ----------
const G = 25, gx = (u: number) => 30 + u * G, gy = (u: number) => 20 + u * G;
const tri = (p: [number, number][]) => pts(p.map(([x, y]) => [gx(x), gy(y)]));
const CONG = 'Same size and shape (congruent)', SIM = 'Same shape, different size (similar)';
type Tr = [key: string, label: string, aliases: string[], p: [number, number][], letter: string, size: string, desc: string, fill: string];
const TRS: Tr[] = [
  ['translation', 'Translation', ['Slide', 'A translation'], [[6, 1], [6, 4], [8, 1]], 'A', CONG, 'Every point slides the same distance in the same direction.', '#90caf9'],
  ['reflection', 'Reflection', ['Flip', 'A reflection'], [[16, 8], [16, 11], [14, 8]], 'B', CONG, 'The figure is flipped over a line, like a mirror image.', '#a5d6a7'],
  ['rotation', 'Rotation', ['Turn', 'A rotation'], [[10, 18], [10, 15], [8, 18]], 'C', CONG, 'The figure is turned around a point.', '#ffcc80'],
  ['dilation', 'Dilation', ['Enlargement', 'A dilation', 'Scale'], [[21, 7], [21, 13], [25, 7]], 'D', SIM, 'The figure is made bigger or smaller by a scale factor.', '#ce93d8'],
];
export const transformations: PackBody = {
  figure: {
    viewBox: [0, 0, 720, 500],
    background: [
      ...Array.from({ length: 28 }, (_, i) => ({ shape: { kind: 'path' as const, d: `M${gx(i)},${gy(0)} L${gx(i)},${gy(18)}` }, stroke: '#e3dcef', strokeWidth: 1 })),
      ...Array.from({ length: 19 }, (_, j) => ({ shape: { kind: 'path' as const, d: `M${gx(0)},${gy(j)} L${gx(27)},${gy(j)}` }, stroke: '#e3dcef', strokeWidth: 1 })),
      { shape: { kind: 'path', d: tri([[6, 8], [6, 11], [8, 8]]) }, fill: '#bdbdbd', stroke: '#424242', strokeWidth: 2 },
      { shape: { kind: 'path', d: `M${gx(11)},${gy(6)} L${gx(11)},${gy(13)}` }, stroke: '#2e7d32', strokeWidth: 2, dash: '6 4' },
      { shape: dot(gx(8), gy(13), 4), fill: '#e65100' },
    ],
    texts: [
      { x: gx(6), y: gy(12) + 2, text: 'Original', size: 12, weight: 700, fill: '#424242' },
      { x: gx(11) + 4, y: gy(13) + 14, text: 'line', size: 11, fill: '#2e7d32' },
      { x: gx(8) + 6, y: gy(13) + 4, text: 'turn point', size: 11, fill: '#e65100' },
    ],
  },
  items: withJobs(TRS.map(([key, label, aliases, p, letter, size, desc, fill]): PackItem => {
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    return { key, label, aliases, fill, stroke: '#424242', region: [{ kind: 'path', d: tri(p) }],
      tag: { x: gx(Math.max(...xs)) + 8, y: gy((Math.min(...ys) + Math.max(...ys)) / 2) + 5, text: letter, size: 18, weight: 700, fill: '#4a3f5c' },
      blurb: desc, facts: { size } };
  })),
  templates: [
    { id: 'name', title: 'Name the move', kind: 'name', prompt: 'Which transformation moves the gray original onto the highlighted figure?', highlight: true, default: true },
    { id: 'locate', title: 'Find the image', kind: 'locate', prompt: 'Click the figure made by a {label} of the gray original.', default: true },
    { id: 'size', title: 'Same size?', kind: 'fact', fact: 'size', choices: [CONG, SIM], prompt: 'After a {label}, how does the image compare with the original?' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which transformation is this? {facts.job}' },
  ],
  factNames: { size: 'Compared with the original' },
};

// ---------- Slope ----------
type Ln = [m: number | null, b: number, slope: string, sign: string];
const LINES: Ln[] = [[2, -1, '2', 'Positive'], [-0.5, 1, '-1/2', 'Negative'], [0, 2, '0', 'Zero'], [null, -1, 'undefined', 'Undefined'], [1 / 3, 0, '1/3', 'Positive'], [-3, 2, '-3', 'Negative']];
const SU = 30, SR = 4;
export const slope: PackBody = (() => {
  const background: Decoration[] = [];
  const texts: FigureText[] = [];
  const items: PackItem[] = LINES.map(([m, b, s, sign], i) => {
    const ox = 20 + (i % 3) * 320 + 150, oy = 20 + Math.floor(i / 3) * 310 + 140;
    const X = (x: number) => ox + x * SU, Y = (y: number) => oy - y * SU;
    background.push(...gridLines(X(-SR), Y(SR), 2 * SR, SU));
    background.push({ shape: { kind: 'path', d: `M${X(-SR)},${oy} L${X(SR)},${oy} M${ox},${Y(SR)} L${ox},${Y(-SR)}` }, stroke: '#6d6480', strokeWidth: 2 });
    let d: string;
    if (m === null) d = `M${X(b)},${Y(SR)} L${X(b)},${Y(-SR)}`;
    else {
      const ends = [-SR, SR].map((x) => [x, m * x + b]).map(([x, y]) => (y > SR ? [(SR - b) / m, SR] : y < -SR ? [(-SR - b) / m, -SR] : [x, y]));
      d = `M${X(ends[0][0])},${Y(ends[0][1])} L${X(ends[1][0])},${Y(ends[1][1])}`;
    }
    texts.push({ x: X(-SR) + 4, y: Y(SR) - 6, text: `Line ${LETTERS[i]}`, size: 14, weight: 700 });
    return {
      key: `line${i}`, label: `Line ${LETTERS[i]}`, aliases: [LETTERS[i]], stroke: ['#e53935', '#1e88e5', '#43a047', '#8e24aa', '#fb8c00', '#00897b'][i],
      region: [{ kind: 'path', d, line: 12 }],
      facts: { slope: s, ...(s === 'undefined' ? { slopeAlt: 'no slope|undefined slope|none' } : {}), sign, ...(m !== null ? { yint: fmt(b) } : {}) },
      blurb: m === null ? 'A vertical line: the run is 0, so its slope is undefined.' : m === 0 ? 'A horizontal line: the rise is 0, so its slope is 0.' : `Slope ${s} (rise over run), crossing the y-axis at ${fmt(b)}.`,
    };
  });
  return {
    figure: { viewBox: [0, 0, 980, 640], background, texts },
    items,
    templates: [
      { id: 'slope', title: 'Find the slope', kind: 'fact', fact: 'slope', math: true, highlight: true, prompt: 'What is the slope of the highlighted line? (Each square is 1.)', default: true },
      { id: 'sign', title: 'Positive or negative?', kind: 'fact', fact: 'sign', choices: ['Positive', 'Negative', 'Zero', 'Undefined'], highlight: true, prompt: 'Is the slope of the highlighted line positive, negative, zero or undefined?', default: true },
      { id: 'find', title: 'Find the line', kind: 'locate', prompt: 'Click the line with a slope of {facts.slope}.' },
      { id: 'yint', title: 'y-intercept', kind: 'fact', fact: 'yint', math: true, highlight: true, prompt: 'What is the y-intercept of the highlighted line?' },
    ],
    factNames: { slope: 'Slope', sign: 'Kind of slope', yint: 'y-intercept' },
  };
})();
