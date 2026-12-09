import type { Decoration, FigureText, PackBody, PackItem, Shape } from '../types';
import { arrowDeco, moveShape, tag, withJobs } from './diagramKit';

// ---------- Human body organs ----------
const NERV = 'Nervous', RESP = 'Respiratory', CIRC = 'Circulatory', DIG = 'Digestive', EXC = 'Excretory (urinary)';
const SYSTEMS = [NERV, RESP, CIRC, DIG, EXC];
const side = (x: number, y: number, t: string, anchor: 'start' | 'end'): FigureText => ({ x, y, text: t, size: 14, anchor, weight: 600, label: true });
export const humanBody: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 640],
    background: [
      { shape: { kind: 'ellipse', cx: 500, cy: 80, rx: 58, ry: 66 }, fill: '#fbe3d0', stroke: '#c99b7a' },
      { shape: { kind: 'path', d: 'M470,140 L530,140 L535,165 L615,180 Q640,190 650,230 L690,440 L660,450 L620,260 L605,330 L600,560 L530,575 L500,585 L470,575 L400,560 L395,330 L380,260 L340,450 L310,440 L350,230 Q360,190 385,180 L465,165 Z' }, fill: '#fbe3d0', stroke: '#c99b7a' },
      { shape: { kind: 'path', d: 'M405,560 L420,640 M595,560 L580,640' }, stroke: '#c99b7a', strokeWidth: 2 },
    ],
  },
  items: withJobs([
    { key: 'brain', label: 'Brain', blurb: 'Controls the body: thinking, memory, senses and movement.', facts: { system: NERV },
      region: [{ kind: 'ellipse', cx: 500, cy: 62, rx: 44, ry: 34 }], fill: '#f4a7c0', stroke: '#b5577a', detail: [{ shape: { kind: 'path', d: 'M470,55 q10,-12 20,0 t20,0 t20,0 M475,75 q12,-10 24,0 t24,0' }, stroke: '#b5577a', strokeWidth: 1.5 }], tag: side(570, 62, 'Brain', 'start') },
    { key: 'lungs', label: 'Lungs', aliases: ['Lung'], blurb: 'Take in oxygen from the air and get rid of carbon dioxide.', facts: { system: RESP },
      region: [{ kind: 'ellipse', cx: 452, cy: 250, rx: 40, ry: 68 }, { kind: 'ellipse', cx: 550, cy: 250, rx: 40, ry: 68 }], fill: '#f8bbd0', stroke: '#c2185b', tag: side(380, 230, 'Lungs', 'end') },
    { key: 'esophagus', label: 'Esophagus', aliases: ['Food pipe', 'Gullet'], blurb: 'The tube that carries food from the mouth down to the stomach.', facts: { system: DIG },
      region: [{ kind: 'path', d: 'M501,150 L501,225 Q503,300 535,330', line: 8 }], stroke: '#e0a96d', tag: side(620, 170, 'Esophagus', 'start') },
    { key: 'heart', label: 'Heart', blurb: 'A muscle that pumps blood through the body.', facts: { system: CIRC },
      region: [{ kind: 'path', d: 'M512,250 C530,228 560,245 548,272 L515,305 L485,272 C472,245 500,230 512,250 Z' }], fill: '#e53935', stroke: '#8e1b18', tag: side(620, 280, 'Heart', 'start') },
    { key: 'liver', label: 'Liver', blurb: 'Cleans the blood and makes bile, which helps digest fat.', facts: { system: DIG },
      region: [{ kind: 'path', d: 'M405,330 Q450,315 520,330 Q505,370 450,372 Q410,365 405,330 Z' }], fill: '#8d4a3b', stroke: '#5a2a20', tag: side(380, 345, 'Liver', 'end') },
    { key: 'stomach', label: 'Stomach', blurb: 'A stretchy bag that mixes food with acid and starts breaking it down.', facts: { system: DIG },
      region: [{ kind: 'path', d: 'M532,325 Q585,318 590,350 Q588,385 545,380 Q520,372 532,350 Z' }], fill: '#f0b27a', stroke: '#a0612a', tag: side(620, 350, 'Stomach', 'start') },
    { key: 'kidneys', label: 'Kidneys', aliases: ['Kidney'], blurb: 'Filter waste from the blood and make urine.', facts: { system: EXC },
      region: [{ kind: 'ellipse', cx: 410, cy: 415, rx: 11, ry: 21 }, { kind: 'ellipse', cx: 590, cy: 415, rx: 11, ry: 21 }], fill: '#a1453a', stroke: '#5e1f18', tag: side(380, 420, 'Kidneys', 'end') },
    { key: 'large-intestine', label: 'Large intestine', aliases: ['Colon'], blurb: 'Absorbs water from leftover food and forms waste.', facts: { system: DIG },
      region: [{ kind: 'path', d: 'M432,525 L432,392 L568,392 L568,525', line: 15 }], stroke: '#c98b5f', tag: side(620, 470, 'Large intestine', 'start') },
    { key: 'small-intestine', label: 'Small intestine', blurb: 'A long folded tube where most nutrients are absorbed into the blood.', facts: { system: DIG },
      region: [{ kind: 'ellipse', cx: 500, cy: 460, rx: 52, ry: 50 }], fill: '#f6c6a0', stroke: '#b07a4f',
      detail: [{ shape: { kind: 'path', d: 'M465,430 q15,-12 30,0 t30,0 M460,455 q15,-12 30,0 t30,0 t20,0 M465,480 q15,-12 30,0 t30,0' }, stroke: '#b07a4f', strokeWidth: 2 }], tag: side(380, 480, 'Small intestine', 'end') },
    { key: 'bladder', label: 'Bladder', aliases: ['Urinary bladder'], blurb: 'Stores urine until it leaves the body.', facts: { system: EXC },
      region: [{ kind: 'ellipse', cx: 500, cy: 548, rx: 24, ry: 16 }], fill: '#ffe082', stroke: '#b28b00', tag: side(380, 555, 'Bladder', 'end') },
  ]),
  templates: [
    { id: 'locate', title: 'Find the organ', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the organ', kind: 'name', prompt: 'Which organ is highlighted?', highlight: true, default: true },
    { id: 'system', title: 'Which body system', kind: 'fact', fact: 'system', choices: SYSTEMS, prompt: 'Which body system is the {label} part of?', default: true },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which organ does this? {facts.job}' },
  ],
  factNames: { system: 'Body system' },
};

// ---------- Food web and energy pyramid ----------
const PROD = 'Producer', PRIM = 'Primary consumer', SEC = 'Secondary consumer', TERT = 'Tertiary consumer', DECO = 'Decomposer';
type Org = [key: string, label: string, emoji: string, x: number, y: number, role: string, eats: string, fill: string];
const ORGS: Org[] = [
  ['grass', 'Grass', '🌾', 90, 520, PROD, '', '#c5e1a5'],
  ['shrub', 'Shrub', '🌿', 270, 520, PROD, '', '#c5e1a5'],
  ['grasshopper', 'Grasshopper', '🦗', 60, 380, PRIM, 'grass', '#fff59d'],
  ['rabbit', 'Rabbit', '🐇', 190, 380, PRIM, 'grass and shrub leaves', '#fff59d'],
  ['mouse', 'Mouse', '🐁', 330, 380, PRIM, 'shrub seeds and berries', '#fff59d'],
  ['frog', 'Frog', '🐸', 70, 240, SEC, 'grasshoppers', '#ffcc80'],
  ['snake', 'Snake', '🐍', 230, 240, SEC, 'mice', '#ffcc80'],
  ['fox', 'Fox', '🦊', 380, 240, SEC, 'rabbits and mice', '#ffcc80'],
  ['hawk', 'Hawk', '🦅', 150, 90, TERT, 'snakes and frogs', '#ef9a9a'],
  ['mushroom', 'Mushroom', '🍄', 440, 520, DECO, 'dead plants and animals', '#d7ccc8'],
];
const EATS: [string, string][] = [['grass', 'grasshopper'], ['grass', 'rabbit'], ['shrub', 'rabbit'], ['shrub', 'mouse'], ['grasshopper', 'frog'], ['mouse', 'snake'], ['rabbit', 'fox'], ['mouse', 'fox'], ['snake', 'hawk'], ['frog', 'hawk']];
const at = (k: string): [number, number] => { const o = ORGS.find((x) => x[0] === k)!; return [o[3], o[4]]; };
const PX = 760, TOP = 200, BASE = 560, HW = 220;
const hw = (y: number) => (HW * (y - TOP)) / (BASE - TOP);
const level = (y1: number, y2: number): Shape => ({ kind: 'path', d: `M${PX - hw(y1)},${y1} L${PX + hw(y1)},${y1} L${PX + hw(y2)},${y2} L${PX - hw(y2)},${y2} Z` });
const LEVELS: [string, string, string[], number, number, string, string][] = [
  ['lvl-producers', 'Producers', ['Producer level', 'First trophic level'], 470, 560, '100%', '#aed581'],
  ['lvl-primary', 'Primary consumers', ['Primary consumer level', 'Herbivores', 'Second trophic level'], 380, 470, '10%', '#fff176'],
  ['lvl-secondary', 'Secondary consumers', ['Secondary consumer level', 'Third trophic level'], 290, 380, '1%', '#ffb74d'],
  ['lvl-tertiary', 'Tertiary consumers', ['Tertiary consumer level', 'Top predators', 'Fourth trophic level'], 200, 290, '0.1%', '#e57373'],
];
export const foodWeb: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 600],
    background: EATS.flatMap(([a, b]) => arrowDeco(at(a), at(b), '#7c7391', 40)),
    texts: [
      ...ORGS.map(([, , e, x, y]) => ({ x, y: y + 10, text: e, size: 28, anchor: 'middle' as const })),
      { x: 20, y: 30, text: 'Arrows point from the food to the eater (the way energy flows).', size: 12, fill: '#6d6480' },
      { x: PX, y: 590, text: 'Energy pyramid: share of the producers’ energy at each level', size: 12, anchor: 'middle', fill: '#6d6480' },
    ],
  },
  items: [
    ...ORGS.map(([key, label, , x, y, role, eats, fill]): PackItem => ({
      key, label, fill, stroke: '#8a7f99', region: [{ kind: 'ellipse', cx: x, cy: y, rx: 34, ry: 34 }],
      tag: { x, y: y + 52, text: label, size: 13, anchor: 'middle', weight: 600, label: true },
      facts: { role, ...(eats ? { eats } : {}) },
      blurb: `${label}: ${role.toLowerCase()}${eats ? `; it eats ${eats}` : '; it makes its own food from sunlight'}.`,
    })),
    ...LEVELS.map(([key, label, aliases, y1, y2, energy, fill]): PackItem => ({
      key, label, aliases, fill, stroke: '#6d6480', region: [level(y1, y2)],
      tag: { x: PX, y: (y1 + y2) / 2 + 5, text: label, size: 14, anchor: 'middle', weight: 600, label: true },
      facts: { energy },
      blurb: `${label}: only about ${energy} of the energy the producers captured gets to this level. About 90% is used or lost as heat at each step.`,
    })),
  ],
  templates: [
    { id: 'locate', title: 'Find it', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'role', title: 'Its role', kind: 'fact', fact: 'role', choices: [PROD, PRIM, SEC, TERT, DECO], prompt: 'In this food web, what role does the {label} play?', default: true },
    { id: 'eats', title: 'Who eats what', kind: 'name', prompt: 'Which living thing in this food web eats {facts.eats}?' },
    { id: 'energy', title: 'Energy at each level', kind: 'fact', fact: 'energy', choices: ['100%', '10%', '1%', '0.1%'], prompt: 'About what share of the producers’ energy reaches the level of {label}?' },
    { id: 'name', title: 'Name the level', kind: 'name', prompt: 'Which level of the energy pyramid is highlighted?', highlight: true, keys: LEVELS.map((l) => l[0]) },
  ],
  subsets: [
    { id: 'all', title: 'Everything', keys: [...ORGS.map((o) => o[0]), ...LEVELS.map((l) => l[0])] },
    { id: 'web', title: 'Food web only', keys: ORGS.map((o) => o[0]) },
    { id: 'pyramid', title: 'Energy pyramid only', keys: LEVELS.map((l) => l[0]) },
  ],
  factNames: { role: 'Role', eats: 'Eats', energy: 'Energy that reaches this level' },
};

// ---------- Plate boundaries ----------
// Panels: divergent 20–320, convergent 350–650, transform 680–980.
const APART = 'Plates move apart', TOGETHER = 'Plates push together', PAST = 'Plates slide past each other';
const plate = '#a1887f', ocean = '#90caf9';
export const plateBoundaries: PackBody = {
  figure: {
    viewBox: [0, 0, 1000, 440],
    background: [
      // divergent
      { shape: { kind: 'rect', x: 20, y: 150, w: 300, h: 50 }, fill: ocean },
      { shape: { kind: 'rect', x: 20, y: 200, w: 140, h: 45 }, fill: plate, stroke: '#5d4037' },
      { shape: { kind: 'rect', x: 180, y: 200, w: 140, h: 45 }, fill: plate, stroke: '#5d4037' },
      { shape: { kind: 'rect', x: 20, y: 245, w: 300, h: 115 }, fill: '#ffccbc' },
      { shape: { kind: 'path', d: 'M150,355 Q165,300 170,215 Q175,300 190,355 Z' }, fill: '#ff7043' },
      ...arrowDeco([140, 225], [70, 225], '#3e2723'), ...arrowDeco([200, 225], [270, 225], '#3e2723'),
      // convergent
      { shape: { kind: 'rect', x: 350, y: 150, w: 150, h: 45 }, fill: ocean },
      { shape: { kind: 'path', d: 'M350,195 L495,195 L600,320 L585,335 L480,235 L350,235 Z' }, fill: '#8d6e63', stroke: '#4e342e' },
      { shape: { kind: 'path', d: 'M505,190 L650,170 L650,250 L520,250 Z' }, fill: '#bcaaa4', stroke: '#5d4037' },
      { shape: { kind: 'rect', x: 350, y: 250, w: 300, h: 110 }, fill: '#ffccbc' },
      { shape: { kind: 'path', d: 'M350,250 L480,250 L585,335 L600,320 L650,360 L350,360 Z' }, fill: '#ffccbc' },
      { shape: { kind: 'path', d: 'M585,335 L600,320 L500,195 L480,235 Z' }, fill: '#8d6e63', stroke: '#4e342e' },
      ...arrowDeco([380, 215], [450, 215], '#3e2723'), ...arrowDeco([640, 210], [575, 210], '#3e2723'),
      // transform (seen from above)
      { shape: { kind: 'rect', x: 680, y: 110, w: 145, h: 250 }, fill: '#c5e1a5', stroke: '#558b2f' },
      { shape: { kind: 'rect', x: 835, y: 110, w: 145, h: 250 }, fill: '#dcedc8', stroke: '#558b2f' },
      ...arrowDeco([750, 300], [750, 170], '#33691e'), ...arrowDeco([910, 170], [910, 300], '#33691e'),
      { shape: { kind: 'path', d: 'M700,200 L800,200 M855,240 L960,240' }, stroke: '#795548', strokeWidth: 3 },
    ],
    texts: [
      { x: 830, y: 395, text: '(seen from above)', size: 12, anchor: 'middle', fill: '#6d6480' },
      { x: 500, y: 430, text: 'Cross-sections, not to scale', size: 12, anchor: 'middle', fill: '#6d6480' },
    ],
  },
  items: withJobs([
    { key: 'divergent', label: 'Divergent boundary', aliases: ['Divergent'], blurb: 'Where two plates move apart and magma rises to make new crust.',
      facts: { motion: APART, example: 'Mid-Atlantic Ridge', forms: 'Mid-ocean ridges, rift valleys and new crust' },
      region: [{ kind: 'rect', x: 20, y: 60, w: 300, h: 300, rx: 8 }], fill: 'rgba(255,255,255,0)', stroke: '#c9c1d6', tag: tag(170, 90, 'Divergent', 18) },
    { key: 'convergent', label: 'Convergent boundary', aliases: ['Convergent'], blurb: 'Where two plates push together; one may sink under the other (subduction).',
      facts: { motion: TOGETHER, example: 'Andes Mountains', forms: 'Trenches, volcanoes and mountains' },
      region: [{ kind: 'rect', x: 350, y: 60, w: 300, h: 300, rx: 8 }], fill: 'rgba(255,255,255,0)', stroke: '#c9c1d6', tag: tag(500, 90, 'Convergent', 18) },
    { key: 'transform', label: 'Transform boundary', aliases: ['Transform', 'Transform fault boundary'], blurb: 'Where two plates slide past each other sideways, causing earthquakes.',
      facts: { motion: PAST, example: 'San Andreas Fault', forms: 'Faults and earthquakes' },
      region: [{ kind: 'rect', x: 680, y: 60, w: 300, h: 300, rx: 8 }], fill: 'rgba(255,255,255,0)', stroke: '#c9c1d6', tag: tag(830, 90, 'Transform', 18) },
    { key: 'ridge', label: 'Mid-ocean ridge', aliases: ['Ocean ridge', 'Ridge'], blurb: 'An underwater mountain chain where new sea floor forms as plates spread apart.',
      region: [{ kind: 'path', d: 'M140,200 Q170,165 200,200 Z' }], fill: '#6d4c41', stroke: '#3e2723', tag: tag(170, 140, 'Mid-ocean ridge', 13) },
    { key: 'magma', label: 'Magma', aliases: ['Rising magma'], blurb: 'Melted rock from the mantle that rises to fill the gap between plates.',
      region: [{ kind: 'ellipse', cx: 170, cy: 320, rx: 22, ry: 30 }], fill: '#ff5722', stroke: '#bf360c', tag: tag(215, 330, 'Magma', 13, 'start') },
    { key: 'trench', label: 'Ocean trench', aliases: ['Trench', 'Deep-sea trench'], blurb: 'A deep valley in the sea floor where one plate sinks under another.',
      region: [{ kind: 'path', d: 'M482,190 L505,190 L495,214 Z' }], fill: '#0d47a1', tag: tag(470, 140, 'Trench', 13) },
    { key: 'subduction', label: 'Subduction zone', aliases: ['Subduction'], blurb: 'Where a heavy ocean plate dives down under another plate into the mantle.',
      region: [{ kind: 'path', d: 'M520,260 L585,330 L570,345 L505,275 Z' }], fill: '#6d4c41', stroke: '#3e2723', tag: tag(520, 345, 'Subduction zone', 13, 'end') },
    { key: 'volcano', label: 'Volcano', aliases: ['Volcanoes', 'Volcanic mountains'], blurb: 'A mountain that forms where melted rock from a sinking plate rises to the surface.',
      region: [{ kind: 'path', d: 'M560,185 L590,135 L605,135 L635,175 Z' }], fill: '#795548', stroke: '#3e2723',
      detail: [{ shape: { kind: 'path', d: 'M592,135 L597,118 L603,135 Z' }, fill: '#ff7043' }], tag: tag(600, 110, 'Volcano', 13) },
    { key: 'fault', label: 'Fault', aliases: ['Fault line', 'Transform fault'], blurb: 'A crack in Earth’s crust where rocks move past each other; earthquakes happen here.',
      region: [{ kind: 'path', d: 'M830,110 L830,360', line: 12 }], stroke: '#5d4037', tag: tag(830, 380, 'Fault', 13) },
  ]),
  templates: [
    { id: 'locate', title: 'Find it', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name it', kind: 'name', prompt: 'What is highlighted?', highlight: true, default: true },
    { id: 'motion', title: 'How the plates move', kind: 'fact', fact: 'motion', choices: [APART, TOGETHER, PAST], prompt: 'How do the plates move at a {label}?', default: true },
    { id: 'example', title: 'Real examples', kind: 'name', prompt: 'What kind of plate boundary formed the {facts.example}?' },
    { id: 'forms', title: 'What forms there', kind: 'name', prompt: 'At which kind of boundary do these form? {facts.forms}' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'What is this? {facts.job}' },
  ],
  factNames: { motion: 'How the plates move', example: 'Example', forms: 'What forms there' },
};

// ---------- Parts of a flower ----------
const STAMEN = 'Stamen (male part)', PISTIL = 'Pistil (female part)';
export const flowerParts: PackBody = {
  figure: { viewBox: [0, 0, 640, 540] },
  items: withJobs([
    { key: 'stem', label: 'Stem', blurb: 'Holds the flower up and carries water and food.', region: [{ kind: 'rect', x: 310, y: 345, w: 20, h: 190, rx: 6 }], fill: '#66bb6a', stroke: '#2e7d32', tag: tag(345, 520, 'Stem', 14, 'start') },
    { key: 'leaf', label: 'Leaf', blurb: 'Makes food for the plant by photosynthesis.', region: [{ kind: 'path', d: 'M312,440 Q250,400 215,440 Q260,478 312,455 Z' }], fill: '#81c784', stroke: '#2e7d32', tag: tag(205, 445, 'Leaf', 14, 'end') },
    { key: 'petal', label: 'Petal', aliases: ['Petals'], blurb: 'Colorful parts that attract pollinators like bees and butterflies.',
      region: [{ kind: 'ellipse', cx: 205, cy: 225, rx: 105, ry: 42, rotate: -32 }, { kind: 'ellipse', cx: 435, cy: 225, rx: 105, ry: 42, rotate: 32 }], fill: '#f48fb1', stroke: '#c2185b', tag: tag(150, 160, 'Petal', 14) },
    { key: 'sepal', label: 'Sepal', aliases: ['Sepals'], blurb: 'Small green leaf-like parts that protected the bud before it opened.',
      region: [{ kind: 'path', d: 'M295,335 Q235,330 200,292 Q262,300 305,322 Z' }, { kind: 'path', d: 'M345,335 Q405,330 440,292 Q378,300 335,322 Z' }], fill: '#9ccc65', stroke: '#558b2f', tag: tag(190, 300, 'Sepal', 14, 'end') },
    { key: 'receptacle', label: 'Receptacle', blurb: 'The top of the stem where the flower parts attach.', region: [{ kind: 'ellipse', cx: 320, cy: 340, rx: 34, ry: 13 }], fill: '#7cb342', stroke: '#33691e', tag: tag(365, 365, 'Receptacle', 13, 'start') },
    { key: 'ovary', label: 'Ovary', blurb: 'Holds the ovules; it grows into the fruit.', facts: { part: PISTIL }, region: [{ kind: 'ellipse', cx: 320, cy: 300, rx: 34, ry: 32 }], fill: '#ce93d8', stroke: '#7b1fa2', tag: tag(395, 305, 'Ovary', 13, 'start') },
    { key: 'ovule', label: 'Ovule', aliases: ['Ovules', 'Egg'], blurb: 'Contains the egg cell; it becomes a seed after fertilization.', facts: { part: PISTIL },
      region: [{ kind: 'ellipse', cx: 308, cy: 296, rx: 7, ry: 7 }, { kind: 'ellipse', cx: 332, cy: 293, rx: 7, ry: 7 }, { kind: 'ellipse', cx: 320, cy: 313, rx: 7, ry: 7 }], fill: '#fff59d', stroke: '#f9a825' },
    { key: 'style', label: 'Style', blurb: 'The tube that connects the stigma to the ovary; pollen grows down it.', facts: { part: PISTIL }, region: [{ kind: 'rect', x: 313, y: 192, w: 14, h: 78, rx: 5 }], fill: '#e1bee7', stroke: '#7b1fa2', tag: tag(300, 240, 'Style', 13, 'end') },
    { key: 'stigma', label: 'Stigma', blurb: 'The sticky tip of the pistil that catches pollen.', facts: { part: PISTIL }, region: [{ kind: 'ellipse', cx: 320, cy: 186, rx: 24, ry: 11 }], fill: '#ab47bc', stroke: '#6a1b9a', tag: tag(320, 165, 'Stigma', 13) },
    { key: 'filament', label: 'Filament', blurb: 'The thin stalk that holds up the anther.', facts: { part: STAMEN },
      region: [{ kind: 'path', d: 'M292,300 L252,190', line: 6 }, { kind: 'path', d: 'M348,300 L388,190', line: 6 }], stroke: '#fbc02d', tag: tag(440, 240, 'Filament', 13, 'start') },
    { key: 'anther', label: 'Anther', blurb: 'Makes pollen (which carries the male cells).', facts: { part: STAMEN },
      region: [{ kind: 'ellipse', cx: 248, cy: 180, rx: 17, ry: 9, rotate: -65 }, { kind: 'ellipse', cx: 392, cy: 180, rx: 17, ry: 9, rotate: 65 }], fill: '#ff8f00', stroke: '#e65100', tag: tag(410, 170, 'Anther', 13, 'start') },
  ]),
  templates: [
    { id: 'locate', title: 'Find the part', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the part', kind: 'name', prompt: 'What is the highlighted part of the flower called?', highlight: true, default: true },
    { id: 'part', title: 'Stamen or pistil?', kind: 'fact', fact: 'part', choices: [STAMEN, PISTIL], prompt: 'Is the {label} part of the stamen or the pistil?' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which part of the flower is this? {facts.job}' },
  ],
  factNames: { part: 'Part of' },
};

// ---------- Lab equipment ----------
type Tool = { key: string; label: string; aliases?: string[]; use: string; measures?: string; unit?: string; shapes: Shape[]; detail?: Decoration[]; fill?: string };
const GLASS = '#e3f2fd', LIQ = '#64b5f6';
const grads = (x: number, y1: number, y2: number, step: number): Decoration => ({ shape: { kind: 'path', d: Array.from({ length: Math.floor((y2 - y1) / step) + 1 }, (_, i) => `M${x},${y1 + i * step} L${x + 12},${y1 + i * step}`).join(' ') }, stroke: '#455a64', strokeWidth: 1 });
const TOOLS: Tool[] = [
  { key: 'beaker', label: 'Beaker', use: 'hold, mix and heat liquids (its marks only give a rough volume)', shapes: [{ kind: 'path', d: 'M28,60 L28,225 L122,225 L122,60 Z' }], detail: [{ shape: { kind: 'rect', x: 30, y: 150, w: 90, h: 73 }, fill: LIQ }, grads(32, 90, 210, 30)] },
  { key: 'erlenmeyer', label: 'Erlenmeyer flask', aliases: ['Flask', 'Conical flask'], use: 'swirl and mix liquids without spilling, thanks to its narrow neck', shapes: [{ kind: 'path', d: 'M60,50 L60,120 L20,225 L130,225 L90,120 L90,50 Z' }], detail: [{ shape: { kind: 'path', d: 'M37,180 L113,180 L128,223 L22,223 Z' }, fill: LIQ }] },
  { key: 'graduated-cylinder', label: 'Graduated cylinder', aliases: ['Measuring cylinder'], use: 'measure the volume of a liquid accurately', measures: 'Volume', unit: 'Milliliters (mL)', shapes: [{ kind: 'rect', x: 55, y: 30, w: 40, h: 190 }, { kind: 'rect', x: 35, y: 218, w: 80, h: 12, rx: 3 }], detail: [{ shape: { kind: 'rect', x: 57, y: 110, w: 36, h: 108 }, fill: LIQ }, grads(57, 45, 205, 16)] },
  { key: 'test-tube', label: 'Test tube', use: 'hold and heat small amounts of a substance', shapes: [{ kind: 'path', d: 'M55,40 L55,190 Q55,225 75,225 Q95,225 95,190 L95,40 Z' }], detail: [{ shape: { kind: 'path', d: 'M57,150 L93,150 L93,190 Q93,222 75,222 Q57,222 57,190 Z' }, fill: '#81c784' }] },
  { key: 'funnel', label: 'Funnel', use: 'pour liquid into a narrow opening, or filter a mixture with filter paper', shapes: [{ kind: 'path', d: 'M15,70 L135,70 L85,140 L85,220 L65,220 L65,140 Z' }] },
  { key: 'dropper', label: 'Dropper', aliases: ['Pipette', 'Eyedropper', 'Medicine dropper'], use: 'add a liquid one drop at a time', shapes: [{ kind: 'ellipse', cx: 75, cy: 60, rx: 18, ry: 26 }, { kind: 'path', d: 'M68,84 L68,200 L75,228 L82,200 L82,84 Z' }], detail: [{ shape: { kind: 'ellipse', cx: 75, cy: 60, rx: 18, ry: 26 }, fill: '#e53935' }] },
  { key: 'balance', label: 'Triple beam balance', aliases: ['Balance', 'Triple-beam balance', 'Scale'], use: 'measure the mass of an object', measures: 'Mass', unit: 'Grams (g)', shapes: [{ kind: 'rect', x: 8, y: 105, w: 135, h: 120, rx: 6 }], fill: '#eceff1',
    detail: [{ shape: { kind: 'rect', x: 10, y: 195, w: 130, h: 28, rx: 4 }, fill: '#78909c' }, { shape: { kind: 'ellipse', cx: 40, cy: 165, rx: 28, ry: 7 }, fill: '#b0bec5', stroke: '#546e7a' }, { shape: { kind: 'rect', x: 36, y: 167, w: 8, h: 28 }, fill: '#90a4ae' }, ...[125, 145, 165].map((y) => ({ shape: { kind: 'rect' as const, x: 60, y, w: 80, h: 6 }, fill: '#546e7a' })), ...[[80, 122], [105, 142], [90, 162]].map(([x, y]) => ({ shape: { kind: 'rect' as const, x, y, w: 6, h: 12 }, fill: '#ffb300' }))] },
  { key: 'thermometer', label: 'Thermometer', use: 'measure temperature', measures: 'Temperature', unit: 'Degrees Celsius (°C)', shapes: [{ kind: 'rect', x: 65, y: 30, w: 20, h: 180, rx: 10 }, { kind: 'ellipse', cx: 75, cy: 215, rx: 17, ry: 17 }], fill: '#fafafa',
    detail: [{ shape: { kind: 'rect', x: 72, y: 110, w: 6, h: 100 }, fill: '#e53935' }, { shape: { kind: 'ellipse', cx: 75, cy: 215, rx: 12, ry: 12 }, fill: '#e53935' }, grads(86, 45, 200, 15)] },
  { key: 'hot-plate', label: 'Hot plate', use: 'heat substances safely without an open flame', shapes: [{ kind: 'rect', x: 15, y: 150, w: 120, h: 60, rx: 6 }, { kind: 'rect', x: 25, y: 133, w: 100, h: 18, rx: 3 }], fill: '#cfd8dc',
    detail: [{ shape: { kind: 'path', d: 'M35,142 L115,142' }, stroke: '#e64a19', strokeWidth: 3 }, { shape: { kind: 'ellipse', cx: 45, cy: 182, rx: 9, ry: 9 }, fill: '#37474f' }, { shape: { kind: 'ellipse', cx: 105, cy: 182, rx: 9, ry: 9 }, fill: '#37474f' }] },
  { key: 'spring-scale', label: 'Spring scale', aliases: ['Force meter', 'Newton meter', 'Spring balance'], use: 'measure force or weight', measures: 'Force (weight)', unit: 'Newtons (N)', shapes: [{ kind: 'rect', x: 58, y: 35, w: 34, h: 150, rx: 8 }, { kind: 'ellipse', cx: 75, cy: 24, rx: 12, ry: 10 }], fill: '#fff8e1',
    detail: [{ shape: { kind: 'path', d: 'M75,50 L65,60 L85,70 L65,80 L85,90 L65,100 L85,110 L75,120 L75,200 Q75,215 88,212' }, stroke: '#5d4037', strokeWidth: 2 }, grads(86, 50, 170, 15)] },
  { key: 'goggles', label: 'Safety goggles', aliases: ['Goggles', 'Safety glasses'], use: 'protect your eyes from splashes and broken glass', shapes: [{ kind: 'ellipse', cx: 45, cy: 130, rx: 35, ry: 26 }, { kind: 'ellipse', cx: 105, cy: 130, rx: 35, ry: 26 }], fill: '#b2ebf2',
    detail: [{ shape: { kind: 'path', d: 'M10,125 L2,120 M140,125 L148,120 M72,122 Q75,115 78,122' }, stroke: '#00838f', strokeWidth: 3 }] },
  { key: 'petri-dish', label: 'Petri dish', use: 'grow bacteria or mold, or hold small samples', shapes: [{ kind: 'ellipse', cx: 75, cy: 160, rx: 62, ry: 22 }], fill: GLASS,
    detail: [{ shape: { kind: 'ellipse', cx: 75, cy: 156, rx: 54, ry: 16 }, stroke: '#90a4ae' }, ...[[55, 155], [85, 150], [95, 162]].map(([cx, cy]) => ({ shape: { kind: 'ellipse' as const, cx, cy, rx: 6, ry: 3 }, fill: '#c0ca33' }))] },
];
export const labEquipment: PackBody = {
  figure: { viewBox: [0, 0, 990, 560] },
  items: TOOLS.map((t, i): PackItem => {
    const dx = 15 + (i % 6) * 162, dy = 10 + Math.floor(i / 6) * 275;
    return {
      key: t.key, label: t.label, aliases: t.aliases, fill: t.fill ?? GLASS, stroke: '#546e7a',
      region: t.shapes.map((s) => moveShape(s, dx, dy)),
      detail: (t.detail ?? []).map((d) => ({ ...d, shape: moveShape(d.shape, dx, dy) })),
      tag: { x: dx + 75, y: dy + 258, text: t.label, size: 14, anchor: 'middle', weight: 600, label: true },
      facts: { use: t.use, ...(t.measures ? { measures: t.measures, unit: t.unit! } : {}) },
      blurb: `Used to ${t.use}.`,
    };
  }),
  templates: [
    { id: 'locate', title: 'Find the tool', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the tool', kind: 'name', prompt: 'What is the highlighted piece of lab equipment called?', highlight: true, default: true },
    { id: 'use', title: 'Which tool would you use?', kind: 'name', prompt: 'Which tool would you use to {facts.use}?', default: true },
    { id: 'measures', title: 'What it measures', kind: 'fact', fact: 'measures', choices: ['Volume', 'Mass', 'Temperature', 'Force (weight)'], prompt: 'What does a {label} measure?' },
    { id: 'unit', title: 'Units', kind: 'fact', fact: 'unit', choices: ['Milliliters (mL)', 'Grams (g)', 'Degrees Celsius (°C)', 'Newtons (N)'], prompt: 'What unit does a {label} measure in?' },
  ],
  factNames: { use: 'Used to', measures: 'Measures', unit: 'Unit' },
};
