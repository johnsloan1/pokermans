import type { PackBody } from '../types';
import { tag, withJobs } from './diagramKit';

const BOTH = 'Both plant and animal cells', PLANT = 'Plant cells only';
const dots = (pts: [number, number][], r = 3.5, fill = '#7a2e4f') => pts.map(([cx, cy]) => ({ shape: { kind: 'ellipse' as const, cx, cy, rx: r, ry: r }, fill }));
const chloro = ([cx, cy, rot]: [number, number, number]) => ({ kind: 'ellipse' as const, cx, cy, rx: 30, ry: 14, rotate: rot });
const CHLORO: [number, number, number][] = [[115, 105, -15], [110, 300, 20], [470, 340, -10], [255, 355, 5], [330, 95, 10]];

const body: PackBody = {
  figure: { viewBox: [0, 0, 640, 440] },
  items: withJobs([
    { key: 'cytoplasm', label: 'Cytoplasm', blurb: 'The jelly-like fluid that fills the cell and holds the organelles.', facts: { found: BOTH },
      region: [{ kind: 'rect', x: 62, y: 62, w: 516, h: 316, rx: 10 }], fill: '#f1f8e6' },
    { key: 'cell-wall', label: 'Cell wall', blurb: 'The stiff outer layer that supports and protects the cell and gives it a boxy shape.', facts: { found: PLANT },
      region: [{ kind: 'path', d: 'M40,40 L600,40 L600,400 L40,400 Z', line: 16 }], stroke: '#5f8f3a', tag: tag(320, 30, 'Cell wall', 13) },
    { key: 'cell-membrane', label: 'Cell membrane', aliases: ['Plasma membrane', 'Membrane'], blurb: 'The thin layer just inside the wall that controls what enters and leaves the cell.', facts: { found: BOTH },
      region: [{ kind: 'path', d: 'M58,58 L582,58 L582,382 L58,382 Z', line: 8 }], stroke: '#b5dc98' },
    { key: 'vacuole', label: 'Central vacuole', aliases: ['Vacuole', 'Large central vacuole', 'Large vacuole'], blurb: 'A huge sac of water that keeps the cell firm (plants wilt when it shrinks).', facts: { found: PLANT },
      region: [{ kind: 'ellipse', cx: 290, cy: 228, rx: 145, ry: 100 }], fill: '#cfe8fb', stroke: '#6aa6d6', tag: tag(290, 233, 'Central vacuole', 15) },
    { key: 'nucleus', label: 'Nucleus', blurb: 'Holds the DNA and controls the cell.', facts: { found: BOTH },
      region: [{ kind: 'ellipse', cx: 505, cy: 140, rx: 52, ry: 44 }], fill: '#d9c9f2', stroke: '#6b4fa0', tag: tag(505, 200, 'Nucleus', 13),
      detail: [{ shape: { kind: 'ellipse', cx: 515, cy: 135, rx: 14, ry: 12 }, fill: '#7b5bb5' }] },
    { key: 'chloroplast', label: 'Chloroplast', aliases: ['Chloroplasts'], blurb: 'The green parts that capture sunlight and make food by photosynthesis.', facts: { found: PLANT },
      region: CHLORO.map(chloro), fill: '#6ab04c', stroke: '#3d7a26', tag: tag(115, 82, 'Chloroplast', 13),
      detail: CHLORO.map(([cx, cy]) => ({ shape: { kind: 'path' as const, d: `M${cx - 18},${cy} L${cx + 18},${cy} M${cx - 10},${cy - 6} L${cx - 10},${cy + 6} M${cx},${cy - 7} L${cx},${cy + 7} M${cx + 10},${cy - 6} L${cx + 10},${cy + 6}` }, stroke: '#2f5f1d', strokeWidth: 1.5 })) },
    { key: 'mitochondrion', label: 'Mitochondrion', aliases: ['Mitochondria'], blurb: 'The powerhouse: turns sugar into energy the cell can use.', facts: { found: BOTH },
      region: [{ kind: 'ellipse', cx: 545, cy: 255, rx: 30, ry: 14, rotate: 75 }], fill: '#f7a072', stroke: '#b85c2c',
      detail: [{ shape: { kind: 'path', d: 'M541,232 l8,6 l-8,6 l8,6 l-8,6 l8,6 l-8,6 l8,6' }, stroke: '#b85c2c', strokeWidth: 2 }] },
    { key: 'golgi', label: 'Golgi apparatus', aliases: ['Golgi body', 'Golgi complex', 'Golgi'], blurb: 'Stacked sacs that package and ship proteins.', facts: { found: BOTH },
      region: [{ kind: 'path', d: 'M80,205 q34,-24 68,0', line: 8 }, { kind: 'path', d: 'M86,221 q28,-20 56,0', line: 8 }, { kind: 'path', d: 'M92,237 q22,-16 44,0', line: 8 }], stroke: '#f2b134' },
    { key: 'rough-er', label: 'Endoplasmic reticulum', aliases: ['ER', 'Rough ER', 'Rough endoplasmic reticulum'], blurb: 'Folded membranes (some with ribosomes) where proteins and fats are made and moved.', facts: { found: BOTH },
      region: [{ kind: 'path', d: 'M440,105 q-18,22 0,44 q18,22 0,44', line: 10 }], stroke: '#e39ab7',
      detail: dots([[440, 105], [431, 127], [440, 149], [449, 171], [440, 193]]) },
    { key: 'ribosomes', label: 'Ribosomes', aliases: ['Ribosome'], blurb: 'Tiny grains that build proteins.', facts: { found: BOTH },
      region: [{ kind: 'ellipse', cx: 548, cy: 345, rx: 22, ry: 15 }], fill: '#f8dbe5',
      detail: dots([[540, 340], [550, 348], [558, 338], [544, 352], [556, 352]], 3) },
  ]),
  templates: [
    { id: 'locate', title: 'Find the part', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the part', kind: 'name', prompt: 'What is the highlighted part of the plant cell called?', highlight: true, default: true },
    { id: 'job', title: 'What it does', kind: 'name', prompt: 'Which part of the plant cell is this? {facts.job}' },
    { id: 'found', title: 'Plant only, or both?', kind: 'fact', fact: 'found', choices: [PLANT, BOTH], prompt: 'Is the {label} found in plant cells only, or in both plant and animal cells?' },
  ],
  factNames: { found: 'Found in' },
};
export default body;
