import type { Decoration, FigureText, PackItem, Shape, TrainingPack } from '../types';
import { US_STATE_SHAPES } from './usStatesShapes';

type Region = 'Northeast' | 'Midwest' | 'South' | 'West';
/** [postal code, name, capital, Census region] */
const STATES: [string, string, string, Region][] = [
  ['AK', 'Alaska', 'Juneau', 'West'], ['ME', 'Maine', 'Augusta', 'Northeast'],
  ['WI', 'Wisconsin', 'Madison', 'Midwest'], ['VT', 'Vermont', 'Montpelier', 'Northeast'], ['NH', 'New Hampshire', 'Concord', 'Northeast'],
  ['WA', 'Washington', 'Olympia', 'West'], ['ID', 'Idaho', 'Boise', 'West'], ['MT', 'Montana', 'Helena', 'West'], ['ND', 'North Dakota', 'Bismarck', 'Midwest'],
  ['MN', 'Minnesota', 'Saint Paul', 'Midwest'], ['IL', 'Illinois', 'Springfield', 'Midwest'], ['MI', 'Michigan', 'Lansing', 'Midwest'], ['NY', 'New York', 'Albany', 'Northeast'],
  ['MA', 'Massachusetts', 'Boston', 'Northeast'],
  ['OR', 'Oregon', 'Salem', 'West'], ['NV', 'Nevada', 'Carson City', 'West'], ['WY', 'Wyoming', 'Cheyenne', 'West'], ['SD', 'South Dakota', 'Pierre', 'Midwest'],
  ['IA', 'Iowa', 'Des Moines', 'Midwest'], ['IN', 'Indiana', 'Indianapolis', 'Midwest'], ['OH', 'Ohio', 'Columbus', 'Midwest'], ['PA', 'Pennsylvania', 'Harrisburg', 'Northeast'],
  ['NJ', 'New Jersey', 'Trenton', 'Northeast'], ['CT', 'Connecticut', 'Hartford', 'Northeast'], ['RI', 'Rhode Island', 'Providence', 'Northeast'],
  ['CA', 'California', 'Sacramento', 'West'], ['UT', 'Utah', 'Salt Lake City', 'West'], ['CO', 'Colorado', 'Denver', 'West'], ['NE', 'Nebraska', 'Lincoln', 'Midwest'],
  ['MO', 'Missouri', 'Jefferson City', 'Midwest'], ['KY', 'Kentucky', 'Frankfort', 'South'], ['WV', 'West Virginia', 'Charleston', 'South'], ['VA', 'Virginia', 'Richmond', 'South'],
  ['MD', 'Maryland', 'Annapolis', 'South'], ['DE', 'Delaware', 'Dover', 'South'],
  ['AZ', 'Arizona', 'Phoenix', 'West'], ['NM', 'New Mexico', 'Santa Fe', 'West'], ['KS', 'Kansas', 'Topeka', 'Midwest'], ['AR', 'Arkansas', 'Little Rock', 'South'],
  ['TN', 'Tennessee', 'Nashville', 'South'], ['NC', 'North Carolina', 'Raleigh', 'South'], ['SC', 'South Carolina', 'Columbia', 'South'],
  ['OK', 'Oklahoma', 'Oklahoma City', 'South'], ['LA', 'Louisiana', 'Baton Rouge', 'South'], ['MS', 'Mississippi', 'Jackson', 'South'], ['AL', 'Alabama', 'Montgomery', 'South'],
  ['GA', 'Georgia', 'Atlanta', 'South'],
  ['HI', 'Hawaii', 'Honolulu', 'West'], ['TX', 'Texas', 'Austin', 'South'], ['FL', 'Florida', 'Tallahassee', 'South'],
];

const CAPITAL_ALIASES: Record<string, string[]> = { MN: ['St. Paul', 'St Paul'] };
const REGION_FILL: Record<Region, string> = { Northeast: '#cfe3ff', Midwest: '#fdf1b8', South: '#ffd6c9', West: '#d4f2d2' };

/**
 * States too small to click or label on the map get a labelled box out in the
 * Atlantic, joined by a line. Clicking the box counts as clicking the state.
 */
const CALLOUTS: Record<string, number> = { MA: 150, RI: 176, CT: 202, NJ: 228, DE: 254, MD: 280 };
const BOX = { x: 944, w: 40, h: 22 };

const items: PackItem[] = STATES.map(([code, name, capital, region]) => {
  const shape = US_STATE_SHAPES[code];
  const region0: Shape[] = [{ kind: 'path', d: shape.d }];
  let tag: FigureText = { x: shape.cx, y: shape.cy + 4.5, text: code, size: 12, anchor: 'middle', weight: 700, label: true };
  const detail: Decoration[] = [];
  const cy = CALLOUTS[code];
  if (cy !== undefined) {
    region0.push({ kind: 'rect', x: BOX.x, y: cy - BOX.h / 2, w: BOX.w, h: BOX.h, rx: 5 });
    detail.push({ shape: { kind: 'path', d: `M${shape.cx},${shape.cy} L${BOX.x},${cy}` }, stroke: '#8a7f99', strokeWidth: 1 });
    tag = { x: BOX.x + BOX.w / 2, y: cy + 4.5, text: code, size: 12, anchor: 'middle', weight: 700, label: true };
  }
  return {
    key: code,
    label: name,
    facts: { code, capital, region, ...(CAPITAL_ALIASES[code] ? { capitalAlt: CAPITAL_ALIASES[code].join('|') } : {}) },
    region: region0,
    fill: REGION_FILL[region],
    detail,
    tag,
    blurb: `${name} (${code}). Capital: ${capital}. Region: ${region}.`,
  };
});

// Region key, bottom right (the Gulf / Atlantic side).
const KEY = (['West', 'Midwest', 'South', 'Northeast'] as Region[]).map((r, i) => ({ r, x: 850, y: 500 + i * 24 }));

const byRegion = (r: Region) => STATES.filter((s) => s[3] === r).map((s) => s[0]);

export const usStates: TrainingPack = {
  id: 'us-states',
  title: 'US states & capitals',
  subject: 'Social Studies',
  courses: ['Grade 8 US History', 'Grade 6–7 Geography', 'US Government'],
  blurb: 'A map of the 50 states. Find each state, name it, and learn its capital.',
  keyNote: 'two-letter postal codes (TX, CA, NY …)',
  keywords: ['state capital', 'capitals', 'fifty states', '50 states', 'united states map', 'us map', 'regions of the united states'],
  noun: 'state',
  figure: {
    viewBox: [-62, 10, 1052, 600],
    background: KEY.map(({ r, x, y }) => ({ shape: { kind: 'rect' as const, x, y, w: 16, h: 16, rx: 3 }, fill: REGION_FILL[r], stroke: '#6d6480' })),
    texts: KEY.map(({ r, x, y }) => ({ x: x + 22, y: y + 13, text: r, size: 13 })),
  },
  items,
  templates: [
    { id: 'capital-of', title: 'Capital of a state', kind: 'fact', fact: 'capital', prompt: 'What is the capital of {label}?', highlight: true, default: true },
    { id: 'state-of-capital', title: 'State from its capital', kind: 'name', prompt: '{facts.capital} is the capital of which state?' },
    { id: 'locate', title: 'Find the state', kind: 'locate', prompt: 'Click {label} on the map.', default: true },
    { id: 'name', title: 'Name the highlighted state', kind: 'name', prompt: 'Which state is highlighted?', highlight: true },
    { id: 'code-of', title: 'Postal code', kind: 'fact', fact: 'code', highlight: true, prompt: 'What is the two-letter postal code for {label}?' },
    { id: 'region-of', title: 'Region', kind: 'fact', fact: 'region', choices: ['Northeast', 'Midwest', 'South', 'West'], prompt: 'Which region of the United States is {label} in?', highlight: true },
  ],
  subsets: [
    { id: 'all', title: 'All 50 states', keys: STATES.map((s) => s[0]) },
    { id: 'west', title: 'West', keys: byRegion('West') },
    { id: 'midwest', title: 'Midwest', keys: byRegion('Midwest') },
    { id: 'south', title: 'South', keys: byRegion('South') },
    { id: 'northeast', title: 'Northeast', keys: byRegion('Northeast') },
  ],
};
