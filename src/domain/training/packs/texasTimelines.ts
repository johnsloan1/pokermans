import type { PackBody } from '../types';
import { dateAt, timeline, type TimelineEntry } from './timelineKit';

// ---------- Six Flags over Texas ----------
const FLAGS: TimelineEntry[] = [
  { key: 'spain', label: 'Spain', at: 1519, spans: [[1519, 1685], [1690, 1821]], fill: '#ffd166', facts: { span: '1519–1685 and 1690–1821', start: '1519' }, blurb: 'Spain claimed Texas from 1519 (Pineda’s map of the coast) and ruled it until Mexico won independence in 1821, except for the short French time.' },
  { key: 'france', label: 'France', at: 1685, spans: [[1685, 1690]], fill: '#8ecae6', facts: { span: '1685–1690', start: '1685' }, blurb: 'La Salle’s colony, Fort St. Louis, gave France a claim from 1685 to 1690.' },
  { key: 'mexico', label: 'Mexico', at: 1821, spans: [[1821, 1836]], fill: '#95d5b2', facts: { span: '1821–1836', start: '1821' }, blurb: 'Texas was part of Mexico from Mexican independence in 1821 until the Texas Revolution in 1836.' },
  { key: 'republic', label: 'Republic of Texas', aliases: ['The Republic of Texas'], at: 1836, spans: [[1836, 1845]], fill: '#f4978e', facts: { span: '1836–1845', start: '1836' }, blurb: 'Texas was its own country from 1836 until it joined the United States in 1845.' },
  { key: 'usa', label: 'United States', aliases: ['USA', 'United States of America', 'US'], at: 1845, spans: [[1845, 1861], [1865, 2025]], fill: '#a0c4ff', facts: { span: '1845–1861 and 1865–today', start: '1845' }, blurb: 'Texas became the 28th state in 1845, left during the Civil War, and has been a state again since 1865 (readmitted in 1870).' },
  { key: 'confederacy', label: 'Confederate States', aliases: ['Confederacy', 'Confederate States of America', 'CSA'], at: 1861, spans: [[1861, 1865]], fill: '#cdb4db', facts: { span: '1861–1865', start: '1861' }, blurb: 'In 1861 Texas seceded from the Union, chiefly to protect slavery, and joined the Confederacy for the Civil War, 1861–1865.' },
];
const flags = timeline(FLAGS, {
  from: 1500, to: 2025, title: 'Six Flags over Texas',
  ticks: [1500, 1600, 1700, 1800, 1900, 2000].map((y) => ({ at: y, text: String(y) })),
});
export const sixFlags: PackBody = {
  ...flags,
  templates: [
    { id: 'locate', title: 'Find it on the timeline', kind: 'locate', prompt: 'Click {label} on the timeline.', default: true },
    { id: 'name', title: 'Name the highlighted flag', kind: 'name', prompt: 'Whose flag flew over Texas at the highlighted time?', highlight: true },
    { id: 'span', title: 'Who ruled when', kind: 'name', prompt: 'Whose flag flew over Texas {facts.span}?', default: true },
    { id: 'start', title: 'Starting year', kind: 'fact', fact: 'start', tolerance: 0, prompt: 'In what year did the {label} period over Texas begin?' },
    { id: 'order', title: 'Put them in order', kind: 'order', prompt: 'Put these in the order their flags first flew over Texas.' },
  ],
};

// ---------- Eras of Texas history ----------
const ERAS: [string, string, number, number, string][] = [
  ['natural', 'Natural Texas and Its People', 1450, 1528, 'American Indians lived across Texas long before Europeans arrived.'],
  ['contact', 'Age of Contact', 1528, 1689, 'Spanish and French explorers like Cabeza de Vaca, Coronado and La Salle came to Texas.'],
  ['spanish', 'Spanish Colonial', 1689, 1821, 'Spain built missions and presidios to hold Texas.'],
  ['mexican', 'Mexican National', 1821, 1835, 'Mexico ruled Texas and Anglo settlers arrived in empresario colonies like Austin’s.'],
  ['revolution', 'Revolution and Republic', 1835, 1845, 'Texans won independence and Texas was an independent republic.'],
  ['statehood', 'Early Statehood', 1845, 1861, 'Texas joined the United States; the U.S.–Mexican War set its border.'],
  ['civil-war', 'Civil War and Reconstruction', 1861, 1874, 'Texas seceded to protect slavery and joined the Confederacy. On June 19, 1865 (Juneteenth), enslaved Texans were told they were free; then Texas was rebuilt and rejoined the Union.'],
  ['cotton', 'Cotton, Cattle, and Railroads', 1874, 1900, 'Cattle drives, railroads and cotton farming grew the Texas economy.'],
  ['oil', 'Age of Oil', 1900, 1930, 'Spindletop started an oil boom that changed Texas.'],
  ['depression', 'Great Depression and World War II', 1930, 1945, 'Hard times in the Dust Bowl and Depression, then Texans served and built for World War II.'],
  ['civil-rights', 'Civil Rights and Conservatism', 1945, 1980, 'Texans fought for civil rights and Texas politics changed.'],
  ['contemporary', 'Contemporary Texas', 1980, 2025, 'A fast-growing state with cities, technology, energy and trade.'],
];
const eras = timeline(ERAS.map(([key, label, a, b, desc], i) => ({
  key, label, at: a, spans: [[a, b]], fill: ['#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff', '#ffc6ff', '#ffadad', '#e9c46a', '#a8dadc', '#cdb4db', '#b7e4c7'][i],
  facts: { start: i === 0 ? '' : String(a), desc, span: i === 0 ? 'before 1528' : `${a}–${b === 2025 ? 'today' : b}` },
  blurb: `${label} (${i === 0 ? 'before 1528' : `${a}–${b === 2025 ? 'today' : b}`}). ${desc}`,
})), { from: 1450, to: 2025, title: 'Eras of Texas history', ticks: [1500, 1600, 1700, 1800, 1850, 1900, 1950, 2000].map((y) => ({ at: y, text: String(y) })) });
// The first era has no starting year to ask about.
for (const it of eras.items) if (!it.facts!.start) delete it.facts!.start;
export const texasEras: PackBody = {
  ...eras,
  templates: [
    { id: 'locate', title: 'Find the era', kind: 'locate', prompt: 'Click the era “{label}” on the timeline.', default: true },
    { id: 'name', title: 'Name the highlighted era', kind: 'name', prompt: 'Which era of Texas history is highlighted?', highlight: true },
    { id: 'describe', title: 'From a description', kind: 'name', prompt: 'Which era is this? {facts.desc}', default: true },
    { id: 'start', title: 'When it began', kind: 'fact', fact: 'start', tolerance: 0, prompt: 'In what year did the era “{label}” begin?' },
    { id: 'order', title: 'Put them in order', kind: 'order', prompt: 'Put these eras in order, earliest first.' },
  ],
};

// ---------- Texas Revolution ----------
const EVENTS: [string, string, [number, number, number], string, string, string[]?][] = [
  ['gonzales', 'Battle of Gonzales', [1835, 10, 2], 'October 2, 1835', 'Texans refused to give back a cannon ("Come and Take It"): the first battle.'],
  ['consultation', 'The Consultation', [1835, 11, 3], 'November 1835', 'Texan delegates met at San Felipe and set up a temporary government.'],
  ['bexar', 'Siege of Béxar', [1835, 12, 10], 'December 1835', 'Texans captured San Antonio from General Cos.', ['Siege of Bexar', 'Battle of Bexar']],
  ['declaration', 'Declaration of Independence', [1836, 3, 2], 'March 2, 1836', 'Delegates at Washington-on-the-Brazos declared Texas independent.', ['Texas Declaration of Independence']],
  ['alamo', 'Fall of the Alamo', [1836, 3, 6], 'March 6, 1836', 'Santa Anna’s army overran the old San Antonio mission after a 13-day siege.', ['Battle of the Alamo', 'The Alamo']],
  ['goliad', 'Goliad Massacre', [1836, 3, 27], 'March 27, 1836', 'Fannin and his captured men were executed on Santa Anna’s orders.', ['Goliad']],
  ['runaway', 'Runaway Scrape', [1836, 4, 5], 'March–April 1836', 'Texan families fled east ahead of the Mexican army.'],
  ['san-jacinto', 'Battle of San Jacinto', [1836, 4, 21], 'April 21, 1836', 'Houston’s army defeated Santa Anna in about 18 minutes.', ['San Jacinto']],
  ['velasco', 'Treaties of Velasco', [1836, 5, 14], 'May 14, 1836', 'Santa Anna agreed to end the war and withdraw his troops.', ['Treaty of Velasco']],
];
const months = [[1835, 10, 'Oct 1835'], [1835, 11, 'Nov'], [1835, 12, 'Dec'], [1836, 1, 'Jan 1836'], [1836, 2, 'Feb'], [1836, 3, 'Mar'], [1836, 4, 'Apr'], [1836, 5, 'May']] as const;
const revolution = timeline(EVENTS.map(([key, label, [y, m, d], date, desc, aliases]) => ({
  key, label, aliases, at: dateAt(y, m, d), facts: { date, desc }, blurb: `${label}, ${date}. ${desc}`,
})), { from: dateAt(1835, 9, 20), to: dateAt(1836, 5, 25), title: 'The Texas Revolution, 1835–1836', ticks: months.map(([y, m, text]) => ({ at: dateAt(y, m, 1), text })) });
export const texasRevolution: PackBody = {
  ...revolution,
  templates: [
    { id: 'locate', title: 'Find the event', kind: 'locate', prompt: 'Click the {label} on the timeline.', default: true },
    { id: 'name', title: 'Name the highlighted event', kind: 'name', prompt: 'Which event is highlighted?', highlight: true },
    { id: 'describe', title: 'From a description', kind: 'name', prompt: 'Which event is this? {facts.desc}', default: true },
    { id: 'date', title: 'When it happened', kind: 'fact', fact: 'date', choices: EVENTS.map((e) => e[3]), prompt: 'When was the {label}?' },
    { id: 'order', title: 'Put them in order', kind: 'order', prompt: 'Put these events in order, earliest first.' },
  ],
};
