import type { Decoration, PackBody, PackItem } from '../types';
import { arrowItem, halfRing, head, ring, tag, withJobs } from './diagramKit';

// ---------- Layers of the Earth ----------
const C = 500, B = 500; // centre x, baseline y
const band = (r1: number, r2: number) => ({ kind: 'path' as const, d: halfRing(C, B, r1, r2) });
const SOLID = 'Solid', SEMI = 'Semi-solid (flows slowly)', LIQUID = 'Liquid';
export const earthLayers: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 600],
    foreground: [{ shape: { kind: 'path', d: 'M900,512 L900,524 L940,524 L940,512' }, stroke: '#4a3f5c', strokeWidth: 2 }],
    texts: [{ x: 20, y: 590, text: 'Half of the Earth, cut open (layers not to scale)', size: 12, fill: '#6d6480' }],
  },
  items: withJobs([
    { key: 'inner-core', label: 'Inner core', blurb: 'The hot center of the Earth: solid iron and nickel, squeezed solid by enormous pressure.', facts: { state: SOLID, made: 'Iron and nickel' },
      region: [band(0, 120)], fill: '#ffd54f', stroke: '#c79a00', tag: tag(C, 450, 'Inner core', 16) },
    { key: 'outer-core', label: 'Outer core', blurb: 'A layer of liquid iron and nickel whose flowing makes Earth’s magnetic field.', facts: { state: LIQUID, made: 'Iron and nickel' },
      region: [band(120, 230)], fill: '#ffa726', stroke: '#c46f00', tag: tag(C, 330, 'Outer core', 16) },
    { key: 'lower-mantle', label: 'Lower mantle', aliases: ['Mesosphere'], blurb: 'The deep, hot, dense rock of the mantle, solid because of the high pressure.', facts: { state: SOLID, made: 'Hot rock rich in iron and magnesium' },
      region: [band(230, 330)], fill: '#ef6c57', stroke: '#a83a2a', tag: tag(C, 225, 'Lower mantle', 16) },
    { key: 'upper-mantle', label: 'Upper mantle', aliases: ['Mantle'], blurb: 'Hot rock below the crust; its slow movement (convection) moves the plates.', facts: { state: SEMI, made: 'Hot rock rich in iron and magnesium' },
      region: [band(330, 370), band(400, 424)], fill: '#f48a6b', stroke: '#b4523a', tag: tag(C, 158, 'Upper mantle', 15) },
    { key: 'asthenosphere', label: 'Asthenosphere', blurb: 'The soft, partly melted layer of the upper mantle that the plates slide on.', facts: { state: SEMI, made: 'Hot, soft rock' },
      region: [band(370, 400)], fill: '#f9b38e', stroke: '#b4523a', tag: tag(C, 120, 'Asthenosphere', 14) },
    { key: 'crust', label: 'Crust', blurb: 'The thin, rocky outer layer we live on: thinner under oceans, thicker under continents.', facts: { state: SOLID, made: 'Rock (granite in continents, basalt under oceans)' },
      region: [band(424, 440)], fill: '#8d6e63', stroke: '#4e342e', tag: tag(C, 52, 'Crust', 14) },
    { key: 'lithosphere', label: 'Lithosphere', blurb: 'The rigid outer shell made of the crust and the top of the mantle; it is broken into tectonic plates.', facts: { state: SOLID, made: 'The crust plus the top of the upper mantle' },
      region: [{ kind: 'rect', x: 895, y: 504, w: 50, h: 26, rx: 4 }], fill: '#ede7f6', stroke: '#4a3f5c', tag: tag(920, 552, 'Lithosphere', 13) },
  ]),
  templates: [
    { id: 'locate', title: 'Find the layer', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the layer', kind: 'name', prompt: 'What is the highlighted layer of the Earth called?', highlight: true, default: true },
    { id: 'state', title: 'Solid or liquid?', kind: 'fact', fact: 'state', choices: [SOLID, SEMI, LIQUID], prompt: 'Is the {label} solid, semi-solid or liquid?' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which layer is this? {facts.job}' },
    { id: 'order', title: 'Surface to center', kind: 'order', prompt: 'Put these layers in order from the surface to the center.', keys: ['crust', 'upper-mantle', 'lower-mantle', 'outer-core', 'inner-core'] },
  ],
  factNames: { state: 'State', made: 'Made of' },
};

// ---------- The water cycle ----------
const cloud = (x: number, y: number, s = 1) => [
  { kind: 'ellipse' as const, cx: x, cy: y, rx: 60 * s, ry: 30 * s },
  { kind: 'ellipse' as const, cx: x - 45 * s, cy: y + 10 * s, rx: 38 * s, ry: 24 * s },
  { kind: 'ellipse' as const, cx: x + 45 * s, cy: y + 10 * s, rx: 40 * s, ry: 24 * s },
  { kind: 'ellipse' as const, cx: x + 5 * s, cy: y - 22 * s, rx: 36 * s, ry: 24 * s },
];
const sunRays: Decoration[] = Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return { shape: { kind: 'path' as const, d: `M${85 + 55 * Math.cos(a)},${85 + 55 * Math.sin(a)} L${85 + 75 * Math.cos(a)},${85 + 75 * Math.sin(a)}` }, stroke: '#f9a825', strokeWidth: 4 }; });
export const waterCycle: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 600],
    background: [
      { shape: { kind: 'rect', x: 0, y: 0, w: 1000, h: 600 }, fill: '#eef7fd' },
      ...sunRays,
      { shape: { kind: 'path', d: 'M470,600 L470,440 C520,430 560,420 600,400 L800,200 L1000,330 L1000,600 Z' }, fill: '#c9b38a', stroke: '#8d7a55' },
      { shape: { kind: 'path', d: 'M770,230 L800,200 L835,223 L815,228 L800,218 L785,232 Z' }, fill: '#ffffff' },
      { shape: { kind: 'path', d: 'M470,600 L470,455 L1000,455 L1000,600 Z' }, fill: '#a68b5b', dash: '6 4', stroke: '#7d6741' },
      { shape: { kind: 'rect', x: 594, y: 330, w: 12, h: 75 }, fill: '#7b5a3a' },
      { shape: { kind: 'ellipse', cx: 600, cy: 315, rx: 36, ry: 34 }, fill: '#5a9e47' },
      ...cloud(720, 110).map((shape) => ({ shape, fill: '#cfd8dc' })),
      ...[0, 1, 2, 3, 4].map((i) => ({ shape: { kind: 'path' as const, d: `M${670 + i * 24},${150} L${660 + i * 24},${200}` }, stroke: '#4a90d9', strokeWidth: 3, dash: '8 6' })),
    ],
    texts: [{ x: 700, y: 520, text: 'Groundwater', size: 13, fill: '#5d4a2c' }],
  },
  items: withJobs([
    { key: 'sun', label: 'Sun', aliases: ['The Sun'], blurb: 'Its energy heats water and drives the whole cycle.', region: [{ kind: 'ellipse', cx: 85, cy: 85, rx: 48, ry: 48 }], fill: '#ffd54f', stroke: '#f9a825', tag: tag(85, 175, 'Sun', 14) },
    { key: 'collection', label: 'Collection', aliases: ['Accumulation', 'Storage'], blurb: 'Water gathers in oceans, lakes and rivers.', region: [{ kind: 'rect', x: 0, y: 440, w: 470, h: 160 }], fill: '#64b5f6', stroke: '#1e6fb8', tag: tag(235, 560, 'Collection (ocean)', 15) },
    arrowItem('evaporation', 'Evaporation', 'M250,425 C240,330 320,250 365,185', [[372, 172, 20, -35]], '#ef6c00', { blurb: 'The Sun heats liquid water and it turns into water vapor (a gas) that rises.', tag: tag(215, 300, 'Evaporation', 14, 'end') }),
    { key: 'condensation', label: 'Condensation', blurb: 'Water vapor cools high in the sky and turns back into tiny liquid drops, forming clouds.', region: cloud(440, 120), fill: '#ffffff', stroke: '#90a4ae', tag: tag(440, 125, 'Condensation', 14) },
    { key: 'precipitation', label: 'Precipitation', blurb: 'Water falls from clouds as rain, snow, sleet or hail.', region: [{ kind: 'rect', x: 650, y: 145, w: 130, h: 60, rx: 6 }], fill: 'rgba(74,144,217,0.08)', stroke: '#4a90d9', tag: tag(800, 180, 'Precipitation', 14, 'start') },
    arrowItem('transpiration', 'Transpiration', 'M605,275 C610,240 620,215 630,190', [[634, 175, 6, -20]], '#2e7d32', { blurb: 'Plants give off water vapor through their leaves.', tag: tag(645, 245, 'Transpiration', 14, 'start') }),
    arrowItem('runoff', 'Runoff', 'M740,248 L640,350 Q580,410 505,428', [[488, 432, -30, 6]], '#00838f', { blurb: 'Water flows over the ground downhill into streams, lakes and the ocean.', tag: tag(560, 385, 'Runoff', 14, 'end') }),
    arrowItem('infiltration', 'Infiltration', 'M905,290 L905,480', [[905, 500, 0, 1]], '#6d4c41', { blurb: 'Water soaks into the soil and becomes groundwater.', tag: tag(920, 400, 'Infiltration', 14, 'start') }),
  ]),
  templates: [
    { id: 'locate', title: 'Find it', kind: 'locate', prompt: 'Click {label} in the water cycle.', default: true },
    { id: 'name', title: 'Name the step', kind: 'name', prompt: 'Which part of the water cycle is highlighted?', highlight: true, default: true },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which part of the water cycle is this? {facts.job}', default: true },
  ],
};

// ---------- The rock cycle ----------
const box = (x: number, y: number, w: number, h: number) => ({ kind: 'rect' as const, x, y, w, h, rx: 14 });
const IGN = 'igneous rock', SED = 'sedimentary rock', MET = 'metamorphic rock';
export const rockCycle: PackBody = {
  figure: { viewBox: [0, 0, 1000, 620] },
  items: withJobs([
    { key: 'igneous', label: 'Igneous rock', aliases: ['Igneous'], blurb: 'Rock that forms when magma or lava cools and hardens.', facts: { examples: 'Granite, basalt, obsidian, pumice' },
      region: [box(400, 40, 200, 80)], fill: '#ef9a9a', stroke: '#b71c1c', tag: tag(500, 86, 'Igneous rock', 18) },
    { key: 'sediment', label: 'Sediment', aliases: ['Sediments'], blurb: 'Loose bits of rock, sand, mud and shells broken off by weathering.', region: [box(60, 250, 200, 70)], fill: '#ffe0b2', stroke: '#a1662f', tag: tag(160, 291, 'Sediment', 18) },
    { key: 'sedimentary', label: 'Sedimentary rock', aliases: ['Sedimentary'], blurb: 'Rock made of layers of sediment pressed and cemented together.', facts: { examples: 'Sandstone, limestone, shale, conglomerate' },
      region: [box(50, 480, 240, 80)], fill: '#ffcc80', stroke: '#a1662f', tag: tag(170, 526, 'Sedimentary rock', 18) },
    { key: 'metamorphic', label: 'Metamorphic rock', aliases: ['Metamorphic'], blurb: 'Rock changed by heat and pressure deep underground, without melting.', facts: { examples: 'Marble, slate, gneiss, quartzite' },
      region: [box(700, 480, 250, 80)], fill: '#b39ddb', stroke: '#4527a0', tag: tag(825, 526, 'Metamorphic rock', 18) },
    { key: 'magma', label: 'Magma', aliases: ['Lava', 'Molten rock'], blurb: 'Melted rock below Earth’s surface.', region: [box(420, 290, 160, 64)], fill: '#ff7043', stroke: '#bf360c', tag: tag(500, 328, 'Magma', 18) },
    arrowItem('cooling', 'Cooling', 'M500,285 L500,150', [[500, 128, 0, -1]], '#c62828', { aliases: ['Cooling and crystallization', 'Cooling and hardening', 'Crystallization', 'Solidification'], facts: { from: 'magma', to: IGN }, blurb: 'Magma or lava loses heat and hardens into igneous rock.', tag: tag(512, 220, 'Cooling', 14, 'start') }),
    arrowItem('melting', 'Melting', 'M760,475 L610,362', [[592, 348, -1, -0.75]], '#e65100', { facts: { from: 'rock', to: 'magma' }, blurb: 'Rock gets so hot deep underground that it melts into magma.', tag: tag(700, 400, 'Melting', 14, 'start') }),
    arrowItem('weathering', 'Weathering and erosion', 'M392,90 C260,105 185,160 168,225', [[164, 244, -0.2, 1]], '#6d4c41', { aliases: ['Weathering', 'Erosion', 'Weathering & erosion'], facts: { from: 'rock at the surface', to: 'sediment' }, blurb: 'Wind, water and ice break rock into pieces and carry them away.', tag: tag(250, 115, 'Weathering and erosion', 14, 'end') }),
    arrowItem('compaction', 'Compaction and cementation', 'M160,328 L165,452', [[166, 472, 0, 1]], '#8d6e63', { aliases: ['Compaction', 'Cementation', 'Compaction & cementation', 'Deposition, compaction and cementation'], facts: { from: 'sediment', to: SED }, blurb: 'Layers of sediment are pressed together and glued (cemented) into rock.', tag: tag(178, 400, 'Compaction and cementation', 14, 'start') }),
    arrowItem('heat-pressure', 'Heat and pressure', ['M300,520 L672,520', 'M605,95 C790,130 840,280 830,452'], [[692, 520, 1, 0], [829, 472, 0, 1]], '#5e35b1', { aliases: ['Heat & pressure', 'Pressure and heat'], facts: { from: `${SED} or ${IGN}`, to: MET }, blurb: 'Deep underground, rock is squeezed and heated until it changes into metamorphic rock, without melting.', tag: tag(490, 508, 'Heat and pressure', 14) }),
  ]),
  templates: [
    { id: 'locate', title: 'Find it', kind: 'locate', prompt: 'Click {label} in the rock cycle.', default: true },
    { id: 'name', title: 'Name it', kind: 'name', prompt: 'What is the highlighted part of the rock cycle?', highlight: true, default: true },
    { id: 'process', title: 'Which process?', kind: 'name', prompt: 'Which process turns {facts.from} into {facts.to}?', default: true },
    { id: 'examples', title: 'Rock examples', kind: 'name', prompt: 'Which type of rock are these? {facts.examples}' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which part of the rock cycle is this? {facts.job}' },
  ],
  factNames: { examples: 'Examples', from: 'Changes', to: 'Into' },
};

// ---------- The solar system ----------
type Body = [key: string, label: string, x: number, r: number, fill: string, kind: string, desc: string, below: boolean];
const ROCKY = 'Rocky (terrestrial) planet', GAS = 'Gas giant', ICE = 'Ice giant';
const BODIES: Body[] = [
  ['mercury', 'Mercury', 150, 6, '#9e9e9e', ROCKY, 'The smallest planet and the closest to the Sun, with almost no atmosphere.', true],
  ['venus', 'Venus', 195, 10, '#e6c07b', ROCKY, 'The hottest planet: its thick clouds trap heat. It spins backward.', false],
  ['earth', 'Earth', 245, 10, '#4f8fd6', ROCKY, 'The only planet known to have life and liquid water on its surface.', true],
  ['mars', 'Mars', 292, 7, '#d84315', ROCKY, 'The red planet, with iron-rich dust and the biggest volcano, Olympus Mons.', false],
  ['jupiter', 'Jupiter', 440, 42, '#d7a86e', GAS, 'The largest planet, with the Great Red Spot storm.', true],
  ['saturn', 'Saturn', 580, 34, '#e8cf8f', GAS, 'Famous for its wide, bright rings of ice and rock.', false],
  ['uranus', 'Uranus', 715, 20, '#8fd3e0', ICE, 'An ice giant tipped on its side, so it rolls around the Sun.', true],
  ['neptune', 'Neptune', 830, 20, '#3f6fd6', ICE, 'The farthest planet from the Sun, with the fastest winds.', false],
];
const ORDER = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
export const solarSystem: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 380],
    background: [{ shape: { kind: 'rect', x: 0, y: 0, w: 1000, h: 380 }, fill: '#1d1b33' }],
    foreground: [{ shape: { kind: 'ellipse', cx: 580, cy: 190, rx: 62, ry: 12, rotate: -12 }, stroke: '#cbb57a', strokeWidth: 4 }],
    texts: [{ x: 990, y: 370, text: 'Sizes and distances not to scale', size: 12, anchor: 'end', fill: '#b9b3d6' }],
  },
  items: withJobs([
    { key: 'sun', label: 'Sun', aliases: ['The Sun'], blurb: 'The star at the center; its gravity holds the planets in orbit.', facts: { kind: 'Star' },
      region: [{ kind: 'ellipse', cx: -60, cy: 190, rx: 150, ry: 150 }], fill: '#ffca28', stroke: '#ff8f00', tag: { x: 20, y: 196, text: 'Sun', size: 16, weight: 700, label: true } },
    ...BODIES.slice(0, 4).map(([key, label, x, r, fill, kind, desc, below], i): PackItem => ({
      key, label, fill, stroke: '#ffffff', blurb: desc, facts: { kind, order: String(i + 1) },
      region: [{ kind: 'ellipse', cx: x, cy: 190, rx: Math.max(r, 9), ry: Math.max(r, 9) }],
      tag: { x, y: below ? 190 + r + 24 : 190 - r - 14, text: label, size: 13, anchor: 'middle', weight: 600, fill: '#ffffff', label: true },
    })),
    { key: 'asteroid-belt', label: 'Asteroid belt', aliases: ['Asteroids', 'The asteroid belt'], blurb: 'A ring of rocky chunks between Mars and Jupiter.',
      region: [{ kind: 'rect', x: 330, y: 120, w: 40, h: 140, rx: 10 }], fill: 'rgba(255,255,255,0.04)', stroke: '#2a2745',
      detail: [[340, 140], [355, 160], [345, 185], [360, 205], [338, 225], [352, 245], [362, 130], [342, 200]].map(([cx, cy]) => ({ shape: { kind: 'ellipse' as const, cx, cy, rx: 3, ry: 2.5 }, fill: '#a1887f' })),
      tag: { x: 350, y: 285, text: 'Asteroid belt', size: 13, anchor: 'middle', weight: 600, fill: '#ffffff', label: true } },
    ...BODIES.slice(4).map(([key, label, x, r, fill, kind, desc, below], i): PackItem => ({
      key, label, fill, stroke: '#ffffff', blurb: desc, facts: { kind, order: String(i + 5) },
      region: [{ kind: 'ellipse', cx: x, cy: 190, rx: r, ry: r }],
      tag: { x, y: below ? 190 + r + 24 : 190 - r - 14, text: label, size: 13, anchor: 'middle', weight: 600, fill: '#ffffff', label: true },
    })),
  ]),
  templates: [
    { id: 'locate', title: 'Find it', kind: 'locate', prompt: 'Click {label}.', default: true },
    { id: 'name', title: 'Name it', kind: 'name', prompt: 'What is highlighted?', highlight: true, default: true },
    { id: 'order', title: 'Planet number', kind: 'fact', fact: 'order', tolerance: 0, prompt: 'Counting out from the Sun, which number planet is {label}?', keys: ORDER },
    { id: 'kind', title: 'Rocky or giant?', kind: 'fact', fact: 'kind', choices: [ROCKY, GAS, ICE], prompt: 'What kind of planet is {label}?', keys: ORDER },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which is this? {facts.job}' },
    { id: 'puzzle', title: 'Put them in order', kind: 'order', prompt: 'Put these planets in order from the Sun outward.', keys: ORDER },
  ],
  factNames: { kind: 'Type', order: 'Planet number from the Sun' },
};

// ---------- Moon phases ----------
/** The lit part of the Moon as seen from Earth (northern hemisphere): t from 0 (new) through 0.5 (full) to 1. */
function litPath(cx: number, cy: number, r: number, t: number): string | null {
  const k = Math.cos(t * 2 * Math.PI); // 1 new, -1 full
  if (k > 0.999) return null;
  if (k < -0.999) return ring(cx, cy, r);
  const rx = Math.abs(k) * r;
  const waxing = t < 0.5, crescent = k > 0;
  const top = `${cx},${cy - r}`, bottom = `${cx},${cy + r}`;
  return waxing
    ? `M${top} A${r},${r} 0 0 1 ${bottom} A${rx},${r} 0 0 ${crescent ? 0 : 1} ${top} Z`
    : `M${top} A${r},${r} 0 0 0 ${bottom} A${rx},${r} 0 0 ${crescent ? 1 : 0} ${top} Z`;
}
const PHASES: [string, string, string, string, string][] = [
  ['new', 'New moon', '', 'None of it', 'about day 0'],
  ['waxing-crescent', 'Waxing crescent', 'Waxing', 'A thin sliver on the right', 'about day 4'],
  ['first-quarter', 'First quarter', 'Waxing', 'The right half', 'about day 7'],
  ['waxing-gibbous', 'Waxing gibbous', 'Waxing', 'More than half', 'about day 11'],
  ['full', 'Full moon', '', 'All of it', 'about day 15'],
  ['waning-gibbous', 'Waning gibbous', 'Waning', 'More than half', 'about day 18'],
  ['third-quarter', 'Third quarter', 'Waning', 'The left half', 'about day 22'],
  ['waning-crescent', 'Waning crescent', 'Waning', 'A thin sliver on the left', 'about day 26'],
];
const MX = 500, MY = 310, MR = 215, IR = 34;
export const moonPhases: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 620],
    background: [
      { shape: { kind: 'rect', x: 0, y: 0, w: 1000, h: 620 }, fill: '#1d1b33' },
      { shape: { kind: 'path', d: ring(MX, MY, MR) }, stroke: '#5c5880', dash: '5 5' },
      { shape: { kind: 'ellipse', cx: MX, cy: MY, rx: 38, ry: 38 }, fill: '#4f8fd6', stroke: '#9ccbff' },
      ...[110, 210, 310, 410, 510].flatMap((y) => [{ shape: { kind: 'path' as const, d: `M20,${y} L110,${y}` }, stroke: '#ffd54f', strokeWidth: 3 }, head(126, y, 1, 0, '#ffd54f', 16)]),
    ],
    texts: [
      { x: 20, y: 60, text: 'Sunlight', size: 16, weight: 700, fill: '#ffd54f' },
      { x: MX, y: MY + 5, text: 'Earth', size: 13, anchor: 'middle', weight: 700, fill: '#ffffff' },
      { x: 990, y: 610, text: 'Each Moon is drawn as it looks from Earth.', size: 12, anchor: 'end', fill: '#b9b3d6' },
    ],
  },
  items: withJobs(PHASES.map(([key, label, wax, lit, day], i): PackItem => {
    const a = Math.PI + (i * Math.PI) / 4; // new moon on the Sun side, then counterclockwise
    const cx = MX + MR * Math.cos(a), cy = MY - MR * Math.sin(a);
    const lp = litPath(cx, cy, IR, i / 8);
    const side = Math.cos(a) < -0.3 ? 'end' : Math.cos(a) > 0.3 ? 'start' : 'middle';
    const tx = side === 'end' ? cx - IR - 10 : side === 'start' ? cx + IR + 10 : cx;
    const ty = side === 'middle' ? (cy < MY ? cy - IR - 12 : cy + IR + 24) : cy + 5;
    return {
      key, label, aliases: [label.replace(' moon', ''), label.replace('Third', 'Last'), label.replace('Third quarter', 'Last quarter')].filter((x) => x !== label),
      fill: '#3a3654', stroke: '#8a85b0', region: [{ kind: 'ellipse', cx, cy, rx: IR, ry: IR }],
      detail: lp ? [{ shape: { kind: 'path', d: lp }, fill: '#f5f0d8' }] : [],
      tag: { x: tx, y: ty, text: label, size: 15, anchor: side, weight: 600, fill: '#ffffff', label: true },
      facts: { ...(wax ? { wax } : {}), lit, day, next: PHASES[(i + 1) % 8][1] },
      blurb: `${label}: ${lit.toLowerCase()} of the side we see is lit (${day} of the 29.5-day cycle).`,
    };
  })),
  templates: [
    { id: 'locate', title: 'Find the phase', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the phase', kind: 'name', prompt: 'Which phase of the Moon is highlighted?', highlight: true, default: true },
    { id: 'wax', title: 'Waxing or waning?', kind: 'fact', fact: 'wax', choices: ['Waxing', 'Waning'], prompt: 'Is the {label} waxing (growing) or waning (shrinking)?' },
    { id: 'next', title: 'What comes next', kind: 'fact', fact: 'next', choices: PHASES.map((p) => p[1]), prompt: 'Which phase comes right after the {label}?' },
    { id: 'order', title: 'Put them in order', kind: 'order', prompt: 'Starting from the new moon, put these phases in order.' },
  ],
  factNames: { wax: 'Waxing or waning', lit: 'How much is lit', day: 'When', next: 'Next phase' },
};
