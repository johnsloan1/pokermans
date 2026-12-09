import type { PackItem, TrainingPack } from '../types';

type Region = 'Northeast' | 'Midwest' | 'South' | 'West';
/** [postal code, name, capital, Census region, tile column, tile row] */
const STATES: [string, string, string, Region, number, number][] = [
  ['AK', 'Alaska', 'Juneau', 'West', 0, 0], ['ME', 'Maine', 'Augusta', 'Northeast', 11, 0],
  ['WI', 'Wisconsin', 'Madison', 'Midwest', 6, 1], ['VT', 'Vermont', 'Montpelier', 'Northeast', 10, 1], ['NH', 'New Hampshire', 'Concord', 'Northeast', 11, 1],
  ['WA', 'Washington', 'Olympia', 'West', 1, 2], ['ID', 'Idaho', 'Boise', 'West', 2, 2], ['MT', 'Montana', 'Helena', 'West', 3, 2], ['ND', 'North Dakota', 'Bismarck', 'Midwest', 4, 2],
  ['MN', 'Minnesota', 'Saint Paul', 'Midwest', 5, 2], ['IL', 'Illinois', 'Springfield', 'Midwest', 6, 2], ['MI', 'Michigan', 'Lansing', 'Midwest', 7, 2], ['NY', 'New York', 'Albany', 'Northeast', 9, 2],
  ['MA', 'Massachusetts', 'Boston', 'Northeast', 10, 2],
  ['OR', 'Oregon', 'Salem', 'West', 1, 3], ['NV', 'Nevada', 'Carson City', 'West', 2, 3], ['WY', 'Wyoming', 'Cheyenne', 'West', 3, 3], ['SD', 'South Dakota', 'Pierre', 'Midwest', 4, 3],
  ['IA', 'Iowa', 'Des Moines', 'Midwest', 5, 3], ['IN', 'Indiana', 'Indianapolis', 'Midwest', 6, 3], ['OH', 'Ohio', 'Columbus', 'Midwest', 7, 3], ['PA', 'Pennsylvania', 'Harrisburg', 'Northeast', 8, 3],
  ['NJ', 'New Jersey', 'Trenton', 'Northeast', 9, 3], ['CT', 'Connecticut', 'Hartford', 'Northeast', 10, 3], ['RI', 'Rhode Island', 'Providence', 'Northeast', 11, 3],
  ['CA', 'California', 'Sacramento', 'West', 1, 4], ['UT', 'Utah', 'Salt Lake City', 'West', 2, 4], ['CO', 'Colorado', 'Denver', 'West', 3, 4], ['NE', 'Nebraska', 'Lincoln', 'Midwest', 4, 4],
  ['MO', 'Missouri', 'Jefferson City', 'Midwest', 5, 4], ['KY', 'Kentucky', 'Frankfort', 'South', 6, 4], ['WV', 'West Virginia', 'Charleston', 'South', 7, 4], ['VA', 'Virginia', 'Richmond', 'South', 8, 4],
  ['MD', 'Maryland', 'Annapolis', 'South', 9, 4], ['DE', 'Delaware', 'Dover', 'South', 10, 4],
  ['AZ', 'Arizona', 'Phoenix', 'West', 2, 5], ['NM', 'New Mexico', 'Santa Fe', 'West', 3, 5], ['KS', 'Kansas', 'Topeka', 'Midwest', 4, 5], ['AR', 'Arkansas', 'Little Rock', 'South', 5, 5],
  ['TN', 'Tennessee', 'Nashville', 'South', 6, 5], ['NC', 'North Carolina', 'Raleigh', 'South', 7, 5], ['SC', 'South Carolina', 'Columbia', 'South', 8, 5],
  ['OK', 'Oklahoma', 'Oklahoma City', 'South', 4, 6], ['LA', 'Louisiana', 'Baton Rouge', 'South', 5, 6], ['MS', 'Mississippi', 'Jackson', 'South', 6, 6], ['AL', 'Alabama', 'Montgomery', 'South', 7, 6],
  ['GA', 'Georgia', 'Atlanta', 'South', 8, 6],
  ['HI', 'Hawaii', 'Honolulu', 'West', 0, 7], ['TX', 'Texas', 'Austin', 'South', 4, 7], ['FL', 'Florida', 'Tallahassee', 'South', 9, 7],
];

const CAPITAL_ALIASES: Record<string, string[]> = { MN: ['St. Paul', 'St Paul'] };
const REGION_FILL: Record<Region, string> = { Northeast: '#cfe3ff', Midwest: '#fdf1b8', South: '#ffd6c9', West: '#d4f2d2' };

const T = 52;
const G = 4;

const items: PackItem[] = STATES.map(([code, name, capital, region, col, row]) => {
  const x = 10 + col * (T + G);
  const y = 34 + row * (T + G);
  return {
    key: code,
    label: name,
    facts: { code, capital, region, ...(CAPITAL_ALIASES[code] ? { capitalAlt: CAPITAL_ALIASES[code].join('|') } : {}) },
    region: [{ kind: 'rect', x, y, w: T, h: T, rx: 6 }],
    fill: REGION_FILL[region],
    tag: { x: x + T / 2, y: y + T / 2 + 6, text: code, size: 16, anchor: 'middle', weight: 700, label: true },
    blurb: `${name} (${code}). Capital: ${capital}. Region: ${region}.`,
  };
});

const byRegion = (r: Region) => STATES.filter((s) => s[3] === r).map((s) => s[0]);

export const usStates: TrainingPack = {
  id: 'us-states',
  title: 'US states & capitals',
  subject: 'Social Studies',
  courses: ['Grade 8 US History', 'Grade 6–7 Geography', 'US Government'],
  blurb: 'A tile map of the 50 states. Find each state, name it, and learn its capital.',
  keyNote: 'two-letter postal codes (TX, CA, NY …)',
  keywords: ['state capital', 'capitals', 'fifty states', '50 states', 'united states map', 'us map', 'regions of the united states'],
  noun: 'state',
  figure: {
    viewBox: [0, 0, 10 + 12 * (T + G) + 6, 34 + 8 * (T + G) + 6],
    texts: [{ x: 10, y: 22, text: 'Each square is one state, placed roughly where it is on the map. Colors show the four regions.', size: 13 }],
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
