import type { PackItem, TrainingPack } from '../types';

/** Symbol and name for elements 1–118, in order. */
const ELEMENTS: [string, string][] = [
  ['H', 'Hydrogen'], ['He', 'Helium'], ['Li', 'Lithium'], ['Be', 'Beryllium'], ['B', 'Boron'], ['C', 'Carbon'], ['N', 'Nitrogen'], ['O', 'Oxygen'], ['F', 'Fluorine'], ['Ne', 'Neon'],
  ['Na', 'Sodium'], ['Mg', 'Magnesium'], ['Al', 'Aluminum'], ['Si', 'Silicon'], ['P', 'Phosphorus'], ['S', 'Sulfur'], ['Cl', 'Chlorine'], ['Ar', 'Argon'], ['K', 'Potassium'], ['Ca', 'Calcium'],
  ['Sc', 'Scandium'], ['Ti', 'Titanium'], ['V', 'Vanadium'], ['Cr', 'Chromium'], ['Mn', 'Manganese'], ['Fe', 'Iron'], ['Co', 'Cobalt'], ['Ni', 'Nickel'], ['Cu', 'Copper'], ['Zn', 'Zinc'],
  ['Ga', 'Gallium'], ['Ge', 'Germanium'], ['As', 'Arsenic'], ['Se', 'Selenium'], ['Br', 'Bromine'], ['Kr', 'Krypton'], ['Rb', 'Rubidium'], ['Sr', 'Strontium'], ['Y', 'Yttrium'], ['Zr', 'Zirconium'],
  ['Nb', 'Niobium'], ['Mo', 'Molybdenum'], ['Tc', 'Technetium'], ['Ru', 'Ruthenium'], ['Rh', 'Rhodium'], ['Pd', 'Palladium'], ['Ag', 'Silver'], ['Cd', 'Cadmium'], ['In', 'Indium'], ['Sn', 'Tin'],
  ['Sb', 'Antimony'], ['Te', 'Tellurium'], ['I', 'Iodine'], ['Xe', 'Xenon'], ['Cs', 'Cesium'], ['Ba', 'Barium'], ['La', 'Lanthanum'], ['Ce', 'Cerium'], ['Pr', 'Praseodymium'], ['Nd', 'Neodymium'],
  ['Pm', 'Promethium'], ['Sm', 'Samarium'], ['Eu', 'Europium'], ['Gd', 'Gadolinium'], ['Tb', 'Terbium'], ['Dy', 'Dysprosium'], ['Ho', 'Holmium'], ['Er', 'Erbium'], ['Tm', 'Thulium'], ['Yb', 'Ytterbium'],
  ['Lu', 'Lutetium'], ['Hf', 'Hafnium'], ['Ta', 'Tantalum'], ['W', 'Tungsten'], ['Re', 'Rhenium'], ['Os', 'Osmium'], ['Ir', 'Iridium'], ['Pt', 'Platinum'], ['Au', 'Gold'], ['Hg', 'Mercury'],
  ['Tl', 'Thallium'], ['Pb', 'Lead'], ['Bi', 'Bismuth'], ['Po', 'Polonium'], ['At', 'Astatine'], ['Rn', 'Radon'], ['Fr', 'Francium'], ['Ra', 'Radium'], ['Ac', 'Actinium'], ['Th', 'Thorium'],
  ['Pa', 'Protactinium'], ['U', 'Uranium'], ['Np', 'Neptunium'], ['Pu', 'Plutonium'], ['Am', 'Americium'], ['Cm', 'Curium'], ['Bk', 'Berkelium'], ['Cf', 'Californium'], ['Es', 'Einsteinium'], ['Fm', 'Fermium'],
  ['Md', 'Mendelevium'], ['No', 'Nobelium'], ['Lr', 'Lawrencium'], ['Rf', 'Rutherfordium'], ['Db', 'Dubnium'], ['Sg', 'Seaborgium'], ['Bh', 'Bohrium'], ['Hs', 'Hassium'], ['Mt', 'Meitnerium'], ['Ds', 'Darmstadtium'],
  ['Rg', 'Roentgenium'], ['Cn', 'Copernicium'], ['Nh', 'Nihonium'], ['Fl', 'Flerovium'], ['Mc', 'Moscovium'], ['Lv', 'Livermorium'], ['Ts', 'Tennessine'], ['Og', 'Oganesson'],
];

/** Standard atomic weights (IUPAC, rounded); [n] = mass number of the most stable isotope for elements with no stable form. */
const MASSES = '1.008 4.003 6.94 9.012 10.81 12.011 14.007 15.999 18.998 20.180 22.990 24.305 26.982 28.085 30.974 32.06 35.45 39.948 39.098 40.078 44.956 47.867 50.942 51.996 54.938 55.845 58.933 58.693 63.546 65.38 69.723 72.630 74.922 78.971 79.904 83.798 85.468 87.62 88.906 91.224 92.906 95.95 [98] 101.07 102.91 106.42 107.87 112.41 114.82 118.71 121.76 127.60 126.90 131.29 132.91 137.33 138.91 140.12 140.91 144.24 [145] 150.36 151.96 157.25 158.93 162.50 164.93 167.26 168.93 173.05 174.97 178.49 180.95 183.84 186.21 190.23 192.22 195.08 196.97 200.59 204.38 207.2 208.98 [209] [210] [222] [223] [226] [227] 232.04 231.04 238.03 [237] [244] [243] [247] [247] [251] [252] [257] [258] [259] [266] [267] [268] [269] [270] [269] [278] [281] [282] [285] [286] [289] [290] [293] [294] [294]'.split(' ');

const GASES = new Set(['H', 'He', 'N', 'O', 'F', 'Ne', 'Cl', 'Ar', 'Kr', 'Xe', 'Rn']);
const LIQUIDS = new Set(['Br', 'Hg']);

const ALIASES: Record<string, string[]> = { Al: ['Aluminium'], S: ['Sulphur'], Cs: ['Caesium'] };

type Family = 'alkali' | 'alkaline' | 'transition' | 'post' | 'metalloid' | 'nonmetal' | 'halogen' | 'noble' | 'lanthanide' | 'actinide';
const FAMILY_NAME: Record<Family, string> = {
  alkali: 'alkali metal', alkaline: 'alkaline earth metal', transition: 'transition metal', post: 'post-transition metal', metalloid: 'metalloid',
  nonmetal: 'nonmetal', halogen: 'halogen', noble: 'noble gas', lanthanide: 'lanthanide', actinide: 'actinide',
};
const FAMILY_FILL: Record<Family, string> = {
  alkali: '#ffd6a5', alkaline: '#fdffb6', transition: '#cfe3ff', post: '#d7e3e8', metalloid: '#caffbf',
  nonmetal: '#bdf0e6', halogen: '#a0e7e5', noble: '#e4c1f9', lanthanide: '#ffc8dd', actinide: '#f7b2c4',
};

function family(z: number, group: number | null): Family {
  if (z >= 57 && z <= 71) return 'lanthanide';
  if (z >= 89 && z <= 103) return 'actinide';
  if (group === 18) return 'noble';
  if (group === 17) return 'halogen';
  if (z === 1) return 'nonmetal';
  if (group === 1) return 'alkali';
  if (group === 2) return 'alkaline';
  if ([5, 14, 32, 33, 51, 52].includes(z)) return 'metalloid';
  if ([6, 7, 8, 15, 16, 34].includes(z)) return 'nonmetal';
  if (group !== null && group >= 3 && group <= 12) return 'transition';
  return 'post';
}

/** Period, group (null for the f-block rows) and drawing position (col 0–17, row 0–9). */
function place(z: number): { period: number; group: number | null; col: number; row: number } {
  if (z >= 57 && z <= 71) return { period: 6, group: null, col: 2 + (z - 57), row: 8 };
  if (z >= 89 && z <= 103) return { period: 7, group: null, col: 2 + (z - 89), row: 9 };
  const starts = [1, 3, 11, 19, 37, 55, 87];
  const period = starts.filter((s) => z >= s).length;
  const i = z - starts[period - 1];
  let group: number;
  if (period === 1) group = z === 1 ? 1 : 18;
  else if (period <= 3) group = i < 2 ? i + 1 : i + 11;
  else if (period <= 5) group = i + 1;
  else group = i < 2 ? i + 1 : i - 14 + 1; // after the 15 f-block elements: Hf is group 4
  return { period, group, col: group - 1, row: period - 1 };
}

const METAL_TYPE = (f: Family) => (f === 'metalloid' ? 'metalloid' : f === 'nonmetal' || f === 'halogen' || f === 'noble' ? 'nonmetal' : 'metal');

function elementFacts(symbol: string, z: number, period: number, group: number | null, fam: Family): Record<string, string> {
  const f: Record<string, string> = { symbol, number: String(z), period: String(period), family: FAMILY_NAME[fam], kind: METAL_TYPE(fam) };
  if (group) f.group = String(group);
  const m = MASSES[z - 1];
  if (m.startsWith('[')) f.massNumber = m.slice(1, -1); else f.mass = m;
  // State at room temperature; not given for elements past 99 (too short-lived to know).
  if (z < 100) f.state = GASES.has(symbol) ? 'gas' : LIQUIDS.has(symbol) ? 'liquid' : 'solid';
  // Valence electrons for the main groups (the usual school rule; helium has 2).
  if (group && (group <= 2 || group >= 13)) f.valence = String(symbol === 'He' ? 2 : group <= 2 ? group : group - 10);
  return f;
}

const CELL = 40;
const GAP = 2;
const TOP = 30;

const items: PackItem[] = ELEMENTS.map(([symbol, name], idx) => {
  const z = idx + 1;
  const p = place(z);
  const fam = family(z, p.group);
  const x = 10 + p.col * (CELL + GAP);
  const y = TOP + p.row * (CELL + GAP) + (p.row >= 8 ? 10 : 0);
  return {
    key: symbol,
    label: name,
    aliases: ALIASES[symbol],
    facts: elementFacts(symbol, z, p.period, p.group, fam),
    region: [{ kind: 'rect', x, y, w: CELL, h: CELL, rx: 3 }],
    fill: FAMILY_FILL[fam],
    tag: { x: x + CELL / 2, y: y + CELL / 2 + 5, text: symbol, size: 14, anchor: 'middle', weight: 700, label: true },
    blurb: `${name} (${symbol}), atomic number ${z}, ${FAMILY_NAME[fam]}.`,
  };
});

// Atomic numbers are printed small in each box (they never give away the name).
const numbers = items.map((it) => {
  const r = it.region[0] as { x: number; y: number };
  return { x: r.x + 3, y: r.y + 10, text: it.facts!.number, size: 8, anchor: 'start' as const };
});

// Color key for the families, in the empty space above the transition metals.
const LEGEND = (Object.keys(FAMILY_NAME) as Family[]).map((fam, i) => {
  const x = 10 + 2.3 * (CELL + GAP) + Math.floor(i / 4) * 140;
  const y = TOP + 6 + (i % 4) * 26;
  return { fam, x, y };
});

const firstN = (n: number) => ELEMENTS.slice(0, n).map(([s]) => s);

export const periodicTable: TrainingPack = {
  id: 'periodic-table',
  title: 'Periodic table',
  subject: 'Science',
  courses: ['Grade 8 Science', 'Chemistry', 'IPC'],
  blurb: 'Find elements by name, symbol and number, and learn where the families sit.',
  keyNote: 'element symbols, case-sensitive (H, He, Na, Cl …)',
  keywords: ['periodic table', 'element', 'atomic number', 'symbol', 'noble gas', 'halogen', 'alkali', 'metalloid', 'valence'],
  noun: 'element',
  figure: {
    viewBox: [0, 0, 10 + 18 * (CELL + GAP) + 8, TOP + 10 * (CELL + GAP) + 24],
    texts: [
      ...numbers,
      ...LEGEND.map(({ fam, x, y }) => ({ x: x + 22, y: y + 12, text: FAMILY_NAME[fam], size: 11 })),
      { x: 10 + 2 * (CELL + GAP) + (CELL / 2), y: TOP + 5 * (CELL + GAP) + CELL / 2 + 4, text: '57–71', size: 9, anchor: 'middle' },
      { x: 10 + 2 * (CELL + GAP) + (CELL / 2), y: TOP + 6 * (CELL + GAP) + CELL / 2 + 4, text: '89–103', size: 9, anchor: 'middle' },
      { x: 10, y: 18, text: 'Groups 1–18 run left to right; periods 1–7 run top to bottom.', size: 12 },
    ],
    background: [
      ...LEGEND.map(({ fam, x, y }) => ({ shape: { kind: 'rect' as const, x, y, w: 16, h: 16, rx: 3 }, fill: FAMILY_FILL[fam], stroke: '#6d6480' })),
      { shape: { kind: 'rect', x: 10 + 2 * (CELL + GAP), y: TOP + 5 * (CELL + GAP), w: CELL, h: CELL, rx: 3 }, fill: '#ffc8dd', stroke: '#8a7f99', dash: '3 2' },
      { shape: { kind: 'rect', x: 10 + 2 * (CELL + GAP), y: TOP + 6 * (CELL + GAP), w: CELL, h: CELL, rx: 3 }, fill: '#f7b2c4', stroke: '#8a7f99', dash: '3 2' },
    ],
  },
  items,
  templates: [
    { id: 'locate', title: 'Find it by name', kind: 'locate', prompt: 'Click {label} on the periodic table.', default: true },
    { id: 'locate-symbol', title: 'Find it by symbol', kind: 'locate', prompt: 'Click the element whose symbol is {facts.symbol}.' },
    { id: 'locate-number', title: 'Find it by atomic number', kind: 'locate', prompt: 'Click element number {facts.number}.' },
    { id: 'name', title: 'Name the highlighted element', kind: 'name', prompt: 'Which element is highlighted?', highlight: true, default: true },
    { id: 'name-from-symbol', title: 'Name from symbol', kind: 'name', prompt: 'Which element has the symbol {facts.symbol}?' },
    { id: 'symbol-of', title: 'Symbol', kind: 'fact', fact: 'symbol', caseSensitive: true, prompt: 'What is the chemical symbol for {label}?', default: true },
    { id: 'number-of', title: 'Atomic number', kind: 'fact', fact: 'number', prompt: 'What is the atomic number of {label}?' },
    { id: 'mass-of', title: 'Atomic mass', kind: 'fact', fact: 'mass', tolerance: 0.5, prompt: 'What is the atomic mass of {label}, in amu? (Rounding to the nearest whole number is fine.)' },
    { id: 'state-of', title: 'State of matter', kind: 'fact', fact: 'state', choices: ['solid', 'liquid', 'gas'], prompt: 'At room temperature, is {label} a solid, a liquid or a gas?' },
    { id: 'kind-of', title: 'Metal, nonmetal or metalloid', kind: 'fact', fact: 'kind', choices: ['metal', 'nonmetal', 'metalloid'], prompt: 'Is {label} a metal, a nonmetal or a metalloid?', highlight: true },
    { id: 'family-of', title: 'Family', kind: 'fact', fact: 'family', choices: Object.values(FAMILY_NAME), prompt: 'Which family does {label} belong to?', highlight: true },
    { id: 'group-of', title: 'Group', kind: 'fact', fact: 'group', prompt: 'Which group (column, 1–18) is {label} in?', highlight: true },
    { id: 'period-of', title: 'Period', kind: 'fact', fact: 'period', prompt: 'Which period (row, 1–7) is {label} in?', highlight: true },
    { id: 'valence-of', title: 'Valence electrons', kind: 'fact', fact: 'valence', prompt: 'How many valence electrons does {label} have?' },
  ],
  subsets: [
    { id: 'first-20', title: 'First 20 elements', keys: firstN(20) },
    { id: 'first-36', title: 'First 36 elements (periods 1–4)', keys: firstN(36) },
    { id: 'main-group', title: 'Main-group elements', keys: items.filter((i) => ['1', '2', '13', '14', '15', '16', '17', '18'].includes(i.facts!.group ?? '')).map((i) => i.key) },
    { id: 'all', title: 'All 118 elements', keys: firstN(118) },
  ],
};
