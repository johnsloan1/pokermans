import type { Decoration, FigureText, PackBody, PackItem } from '../types';
import { ELEMENTS } from './elementsData';
import { ring, tag, withJobs } from './diagramKit';

// ---------- Parts of an atom (a lithium-7 atom) ----------
const ball = (cx: number, cy: number, r = 13) => ({ kind: 'ellipse' as const, cx, cy, rx: r, ry: r });
const PROTONS: [number, number][] = [[306, 208], [333, 232], [323, 196]];
const NEUTRONS: [number, number][] = [[334, 206], [307, 234], [320, 222], [294, 220]];
const ELECTRONS: [number, number][] = [[420, 220], [220, 220], [402, 77]];
const plus: FigureText[] = PROTONS.map(([x, y]) => ({ x, y: y + 5, text: '+', size: 15, anchor: 'middle', weight: 700, fill: '#fff' }));
const minus: FigureText[] = ELECTRONS.map(([x, y]) => ({ x, y: y + 4, text: '−', size: 14, anchor: 'middle', weight: 700, fill: '#fff' }));

export const atomParts: PackBody = {
  figure: { viewBox: [0, 0, 640, 440], texts: [...plus, ...minus, { x: 20, y: 425, text: 'A lithium atom (not to scale)', size: 12, fill: '#6d6480' }] },
  items: withJobs([
    { key: 'shell', label: 'Energy level', aliases: ['Electron shell', 'Shell', 'Energy levels', 'Orbit', 'Electron cloud'], blurb: 'The paths (shells) around the nucleus where electrons are found. Inner levels fill first.',
      facts: { where: 'Around the nucleus' }, region: [{ kind: 'path', d: ring(320, 220, 100), line: 9 }, { kind: 'path', d: ring(320, 220, 165), line: 9 }], stroke: '#c5d3e8', tag: tag(320, 48, 'Energy level', 13) },
    { key: 'nucleus', label: 'Nucleus', blurb: 'The tiny, dense center of the atom, made of protons and neutrons. Almost all the mass is here.',
      facts: { charge: 'Positive', where: 'The center of the atom' }, region: [ball(320, 218, 50)], fill: '#f6ecd5', stroke: '#c9b27a', tag: tag(320, 292, 'Nucleus', 13) },
    { key: 'neutron', label: 'Neutron', aliases: ['Neutrons'], blurb: 'A particle in the nucleus with no charge. It adds mass.',
      facts: { charge: 'Neutral', where: 'In the nucleus', mass: 'About 1 amu' }, region: NEUTRONS.map(([x, y]) => ball(x, y)), fill: '#9e9e9e', stroke: '#616161' },
    { key: 'proton', label: 'Proton', aliases: ['Protons'], blurb: 'A positive particle in the nucleus. The number of them is the atomic number and decides the element.',
      facts: { charge: 'Positive', where: 'In the nucleus', mass: 'About 1 amu' }, region: PROTONS.map(([x, y]) => ball(x, y)), fill: '#e53935', stroke: '#9b1c1a' },
    { key: 'electron', label: 'Electron', aliases: ['Electrons'], blurb: 'A tiny negative particle that moves around the nucleus. They form chemical bonds.',
      facts: { charge: 'Negative', where: 'In energy levels around the nucleus', mass: 'Almost nothing (about 1/1836 amu)' }, region: ELECTRONS.map(([x, y]) => ball(x, y, 11)), fill: '#1e88e5', stroke: '#0d47a1' },
  ]),
  templates: [
    { id: 'locate', title: 'Find the part', kind: 'locate', prompt: 'Click a {label}.', default: true },
    { id: 'name', title: 'Name the part', kind: 'name', prompt: 'What is the highlighted part of the atom called?', highlight: true, default: true },
    { id: 'charge', title: 'Its charge', kind: 'fact', fact: 'charge', choices: ['Positive', 'Negative', 'Neutral'], prompt: 'What is the charge of a {label}?' },
    { id: 'where', title: 'Where it is', kind: 'fact', fact: 'where', choices: ['In the nucleus', 'In energy levels around the nucleus', 'The center of the atom', 'Around the nucleus'], prompt: 'Where in the atom is a {label}?' },
    { id: 'job', title: 'From a description', kind: 'name', prompt: 'Which part of the atom is this? {facts.job}' },
  ],
  factNames: { charge: 'Charge', where: 'Where', mass: 'Mass' },
};

// ---------- Bohr models of the first 20 elements ----------
/** Neutrons in the most common isotope. */
const NEUTRON_COUNT = [0, 2, 4, 5, 6, 6, 7, 8, 10, 10, 12, 12, 14, 14, 16, 16, 18, 22, 20, 20];
const shellsOf = (z: number) => { const out: number[] = []; let left = z; for (const cap of [2, 8, 8, 2]) { const n = Math.min(cap, left); if (n) out.push(n); left -= n; } return out; };
const RADII = [24, 42, 60, 78];

export const bohrModels: PackBody = (() => {
  const items: PackItem[] = [];
  const texts: FigureText[] = [];
  ELEMENTS.slice(0, 20).forEach(([sym, name], i) => {
    const z = i + 1, col = i % 5, row = Math.floor(i / 5);
    const cx = 100 + col * 200, cy = 100 + row * 200;
    const shells = shellsOf(z);
    const detail: Decoration[] = shells.map((_, s) => ({ shape: { kind: 'path', d: ring(cx, cy, RADII[s]) }, stroke: '#9aa9c7', strokeWidth: 1.2 }));
    detail.push({ shape: { kind: 'ellipse', cx, cy, rx: 15, ry: 15 }, fill: '#f4b183', stroke: '#b9703f' });
    shells.forEach((n, s) => {
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / n + s * 0.3;
        detail.push({ shape: { kind: 'ellipse', cx: cx + RADII[s] * Math.cos(a), cy: cy + RADII[s] * Math.sin(a), rx: 5, ry: 5 }, fill: '#1e88e5' });
      }
    });
    texts.push({ x: cx, y: cy + 4, text: `${z}p`, size: 10, anchor: 'middle', weight: 700 });
    const outer = shells[shells.length - 1];
    items.push({
      key: sym, label: name, aliases: [sym], fill: '#ffffff', stroke: '#e3dcef',
      region: [{ kind: 'ellipse', cx, cy, rx: 90, ry: 90 }], detail,
      tag: { x: cx, y: cy - 82, text: `${name} (${sym})`, size: 13, anchor: 'middle', weight: 600, label: true },
      facts: { symbol: sym, number: String(z), protons: String(z), electrons: String(z), neutrons: String(NEUTRON_COUNT[i]), shells: String(shells.length), valence: String(outer), config: shells.join(', '), configAlt: [shells.join(','), shells.join(' '), shells.join('-')].join('|') },
      blurb: `${name} has ${z} proton${z > 1 ? 's' : ''} and ${z} electron${z > 1 ? 's' : ''}, arranged ${shells.join(', ')}, so ${outer} valence electron${outer > 1 ? 's' : ''}.`,
    });
  });
  return {
    figure: { viewBox: [0, 0, 1000, 800], texts },
    items,
    templates: [
      { id: 'locate', title: 'Find the model', kind: 'locate', prompt: 'Click the Bohr model of {label}.', default: true },
      { id: 'name', title: 'Which element?', kind: 'name', prompt: 'Which element does the highlighted Bohr model show? (Count the protons or electrons.)', highlight: true, default: true },
      { id: 'valence', title: 'Valence electrons', kind: 'fact', fact: 'valence', tolerance: 0, prompt: 'How many valence electrons does an atom of {label} have?', default: true },
      { id: 'shells', title: 'Energy levels', kind: 'fact', fact: 'shells', tolerance: 0, prompt: 'How many energy levels (shells) hold electrons in an atom of {label}?' },
      { id: 'protons', title: 'Protons', kind: 'fact', fact: 'protons', tolerance: 0, prompt: 'How many protons does an atom of {label} have?' },
      { id: 'neutrons', title: 'Neutrons', kind: 'fact', fact: 'neutrons', tolerance: 0, prompt: 'How many neutrons are in the most common atom of {label}?' },
      { id: 'config', title: 'Electron arrangement', kind: 'fact', fact: 'config', prompt: 'How are the electrons of {label} arranged in shells? (Give the number in each shell, inner shell first, separated by commas.)' },
    ],
    subsets: [
      { id: 'first-10', title: 'First 10 (H to Ne)', keys: ELEMENTS.slice(0, 10).map((e) => e[0]) },
      { id: 'all', title: 'All 20 (H to Ca)', keys: ELEMENTS.slice(0, 20).map((e) => e[0]) },
    ],
    factNames: { protons: 'Protons', electrons: 'Electrons', neutrons: 'Neutrons (most common atom)', shells: 'Energy levels', config: 'Electrons per shell' },
  };
})();
