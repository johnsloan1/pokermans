import type { TrainingPack } from '../types';

const ring = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 ${-rx * 2},0`;
const dots = (pts: [number, number][], r = 3.5, fill = '#7a2e4f') => pts.map(([cx, cy]) => ({ shape: { kind: 'ellipse' as const, cx, cy, rx: r, ry: r }, fill }));

export const animalCell: TrainingPack = {
  id: 'animal-cell',
  title: 'Animal cell',
  subject: 'Science',
  courses: ['Grade 7 Science', 'Biology'],
  blurb: 'Point to each organelle and name it: nucleus, mitochondria, ER, Golgi and more.',
  keyNote: 'organelle keys: nucleus, nucleolus, cell-membrane, cytoplasm, mitochondrion, rough-er, smooth-er, golgi, ribosomes, lysosome, vacuole, centrioles',
  keywords: ['organelle', 'animal cell', 'cell membrane', 'mitochondria', 'mitochondrion', 'nucleus', 'golgi', 'endoplasmic reticulum', 'ribosome', 'lysosome', 'cytoplasm', 'vacuole'],
  noun: 'organelle',
  figure: { viewBox: [0, 0, 640, 440] },
  items: [
    { key: 'cytoplasm', label: 'Cytoplasm', blurb: 'The jelly-like fluid that fills the cell and holds the organelles.',
      region: [{ kind: 'ellipse', cx: 320, cy: 220, rx: 282, ry: 187 }], fill: '#fdeef2' },
    { key: 'cell-membrane', label: 'Cell membrane', aliases: ['Plasma membrane', 'Membrane'], blurb: 'The thin outer layer that controls what enters and leaves the cell.',
      region: [{ kind: 'path', d: ring(320, 220, 288, 193), line: 14 }], stroke: '#e48fae' },
    { key: 'nucleus', label: 'Nucleus', blurb: 'Holds the DNA and controls the cell.',
      region: [{ kind: 'ellipse', cx: 320, cy: 205, rx: 86, ry: 70 }], fill: '#d9c9f2', stroke: '#6b4fa0',
      detail: [{ shape: { kind: 'path', d: 'M262,190 q12,-14 24,0 t24,0 M300,240 q10,-12 20,0 t20,0 M360,170 q8,-10 16,0' }, stroke: '#9a86c4', strokeWidth: 2 }] },
    { key: 'nucleolus', label: 'Nucleolus', blurb: 'The dense spot inside the nucleus that makes ribosomes.',
      region: [{ kind: 'ellipse', cx: 345, cy: 200, rx: 24, ry: 20 }], fill: '#7b5bb5', stroke: '#4b3480' },
    { key: 'rough-er', label: 'Rough endoplasmic reticulum', aliases: ['Rough ER', 'RER'], blurb: 'Folded membranes studded with ribosomes, where proteins are made.',
      region: [{ kind: 'path', d: 'M418,150 q24,30 0,60 q-24,30 0,60', line: 12 }, { kind: 'path', d: 'M446,140 q26,35 0,70 q-26,35 0,70', line: 12 }], stroke: '#e39ab7',
      detail: dots([[418, 150], [430, 178], [418, 210], [406, 240], [418, 270], [446, 140], [459, 175], [446, 210], [433, 245], [446, 280]]) },
    { key: 'smooth-er', label: 'Smooth endoplasmic reticulum', aliases: ['Smooth ER', 'SER'], blurb: 'Tube-shaped membranes with no ribosomes; they make lipids.',
      region: [{ kind: 'path', d: 'M455,315 q15,-14 30,0 q15,14 30,0 q15,-14 30,0', line: 11 }, { kind: 'path', d: 'M455,340 q15,-14 30,0 q15,14 30,0 q15,-14 30,0', line: 11 }], stroke: '#8fc6db' },
    { key: 'golgi', label: 'Golgi apparatus', aliases: ['Golgi body', 'Golgi complex', 'Golgi'], blurb: 'Stacked sacs that package and ship proteins.',
      region: [{ kind: 'path', d: 'M140,300 q45,-34 90,0', line: 9 }, { kind: 'path', d: 'M148,318 q37,-28 74,0', line: 9 }, { kind: 'path', d: 'M156,336 q29,-22 58,0', line: 9 }], stroke: '#f2b134',
      detail: dots([[238, 292], [244, 306], [133, 292]], 5, '#f2b134') },
    { key: 'mitochondrion', label: 'Mitochondrion', aliases: ['Mitochondria'], blurb: 'The powerhouse: turns food into energy the cell can use.',
      region: [{ kind: 'ellipse', cx: 165, cy: 140, rx: 48, ry: 21, rotate: -20 }, { kind: 'ellipse', cx: 300, cy: 352, rx: 46, ry: 20, rotate: 8 }], fill: '#f7a072', stroke: '#b85c2c',
      detail: [
        { shape: { kind: 'path', d: 'M127,150 l10,-16 l8,20 l9,-20 l9,20 l9,-20 l9,18 l9,-16' }, stroke: '#b85c2c', strokeWidth: 2 },
        { shape: { kind: 'path', d: 'M262,350 l9,-12 l8,16 l9,-16 l9,16 l9,-16 l9,16 l9,-12' }, stroke: '#b85c2c', strokeWidth: 2 },
      ] },
    { key: 'ribosomes', label: 'Ribosomes', aliases: ['Ribosome'], blurb: 'Tiny grains that build proteins, free in the cytoplasm or on the rough ER.',
      region: [{ kind: 'ellipse', cx: 395, cy: 330, rx: 26, ry: 18 }], fill: '#f8dbe5',
      detail: dots([[384, 324], [396, 334], [408, 322], [390, 340], [404, 340], [380, 336]], 3.5) },
    { key: 'lysosome', label: 'Lysosome', blurb: 'A small sac of enzymes that breaks down waste.',
      region: [{ kind: 'ellipse', cx: 528, cy: 210, rx: 19, ry: 19 }], fill: '#b39ddb', stroke: '#6f58a8',
      detail: dots([[522, 205], [533, 214], [526, 218]], 2.5, '#6f58a8') },
    { key: 'vacuole', label: 'Vacuole', blurb: 'A small storage sac for water and nutrients (much bigger in plant cells).',
      region: [{ kind: 'ellipse', cx: 205, cy: 222, rx: 32, ry: 23 }], fill: '#d6eefc', stroke: '#7fb2d6' },
    { key: 'centrioles', label: 'Centrioles', aliases: ['Centriole', 'Centrosome'], blurb: 'A pair of short tubes that help the cell divide.',
      region: [{ kind: 'rect', x: 378, y: 82, w: 46, h: 34, rx: 6 }], fill: '#f3e6c4',
      detail: [{ shape: { kind: 'rect', x: 384, y: 92, w: 18, h: 9, rx: 2 }, fill: '#c9a227' }, { shape: { kind: 'rect', x: 406, y: 88, w: 9, h: 20, rx: 2 }, fill: '#c9a227' }] },
  ],
  templates: [
    { id: 'locate', title: 'Find the part', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the part', kind: 'name', prompt: 'What is the highlighted part of the cell called?', highlight: true, default: true },
    { id: 'job', title: 'What it does', kind: 'fact', fact: 'job', prompt: 'Which part of the cell is this? {facts.job}' },
  ],
};

// "What it does" asks from the blurb.
for (const it of animalCell.items) it.facts = { ...it.facts, job: it.blurb ?? '' };
