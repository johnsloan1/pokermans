import type { PackBody, PackItem } from '../types';
import type { TxPoint } from './texasMap';
import { REGION_NAME, REGION_NAMES, baseFigure, pin, type RegionKey } from './texasBase';

type Place = { key: string; at: TxPoint; label: string; aliases?: string[]; region?: RegionKey; event?: string; year?: number; note?: string; side?: 'left' | 'right' | 'above' | 'below' };

const CITIES: Place[] = [
  { key: 'austin', at: 'austin', label: 'Austin', note: 'The capital of Texas since 1839.' },
  { key: 'houston', at: 'houston', label: 'Houston', region: 'CP', note: 'The largest city in Texas, named for Sam Houston.', side: 'above' },
  { key: 'dallas', at: 'dallas', label: 'Dallas', region: 'CP', side: 'right' },
  { key: 'fort-worth', at: 'fort-worth', label: 'Fort Worth', region: 'NC', note: '"Where the West begins": a stop on the cattle drives.', side: 'left' },
  { key: 'lewisville', at: 'lewisville', label: 'Lewisville', note: 'On Lewisville Lake, north of Dallas.', side: 'above' },
  { key: 'el-paso', at: 'el-paso', label: 'El Paso', region: 'MB', event: 'Ysleta Mission, the oldest mission in Texas, was founded near here', year: 1682 },
  { key: 'lubbock', at: 'lubbock', label: 'Lubbock', region: 'GP' },
  { key: 'amarillo', at: 'amarillo', label: 'Amarillo', region: 'GP' },
  { key: 'midland', at: 'midland', label: 'Midland', region: 'GP', note: 'Oil town of the Permian Basin.' },
  { key: 'san-angelo', at: 'san-angelo', label: 'San Angelo', region: 'GP' },
  { key: 'abilene', at: 'abilene', label: 'Abilene', region: 'NC' },
  { key: 'wichita-falls', at: 'wichita-falls', label: 'Wichita Falls', region: 'NC' },
  { key: 'waco', at: 'waco', label: 'Waco', side: 'left' },
  { key: 'tyler', at: 'tyler', label: 'Tyler', region: 'CP', side: 'right' },
  { key: 'corpus-christi', at: 'corpus-christi', label: 'Corpus Christi', region: 'CP', side: 'left' },
  { key: 'laredo', at: 'laredo', label: 'Laredo', region: 'CP' },
  { key: 'brownsville', at: 'brownsville', label: 'Brownsville', region: 'CP' },
];

const HISTORIC: Place[] = [
  { key: 'alamo', at: 'alamo', label: 'San Antonio (the Alamo)', aliases: ['San Antonio', 'The Alamo', 'Alamo'], event: 'Texan defenders fell to Santa Anna’s army after a 13-day siege of an old mission', year: 1836, side: 'left' },
  { key: 'gonzales', at: 'gonzales', label: 'Gonzales', region: 'CP', event: 'The first battle of the Texas Revolution was fought over a cannon ("Come and Take It")', year: 1835, side: 'below' },
  { key: 'goliad', at: 'goliad', label: 'Goliad', region: 'CP', event: 'Fannin’s captured men were executed on Santa Anna’s orders', year: 1836 },
  { key: 'washington', at: 'washington', label: 'Washington-on-the-Brazos', aliases: ['Washington on the Brazos', 'Washington'], region: 'CP', event: 'Delegates signed the Texas Declaration of Independence', year: 1836, side: 'above' },
  { key: 'san-jacinto', at: 'san-jacinto', label: 'San Jacinto', region: 'CP', event: 'Sam Houston’s army defeated Santa Anna in 18 minutes and won Texas independence', year: 1836, side: 'below' },
  { key: 'velasco', at: 'velasco', label: 'Velasco', region: 'CP', event: 'Santa Anna signed treaties to end the fighting and remove his army', year: 1836, side: 'below' },
  { key: 'san-felipe', at: 'san-felipe', label: 'San Felipe de Austin', aliases: ['San Felipe'], region: 'CP', event: 'Stephen F. Austin set up the capital of his colony here', year: 1824, side: 'left' },
  { key: 'nacogdoches', at: 'nacogdoches', label: 'Nacogdoches', region: 'CP', event: 'Haden Edwards led the Fredonian Rebellion against Mexico here', year: 1826, side: 'above' },
  { key: 'fort-parker', at: 'fort-parker', label: 'Fort Parker', region: 'CP', event: 'A Comanche raid captured Cynthia Ann Parker, mother of Quanah Parker', year: 1836, side: 'right' },
  { key: 'galveston', at: 'galveston', label: 'Galveston', region: 'CP', event: 'General Granger announced that enslaved people in Texas were free (Juneteenth)', year: 1865, side: 'right' },
  { key: 'sabine-pass', at: 'sabine-pass', label: 'Sabine Pass', region: 'CP', event: 'Dick Dowling’s small Confederate force turned back a Union invasion fleet', year: 1863, side: 'below' },
  { key: 'palmito-ranch', at: 'palmito-ranch', label: 'Palmito Ranch', region: 'CP', event: 'The last land battle of the Civil War was fought, after the war had ended', year: 1865 },
  { key: 'adobe-walls', at: 'adobe-walls', label: 'Adobe Walls', region: 'GP', event: 'Quanah Parker led an attack on buffalo hunters, starting the Red River War', year: 1874 },
  { key: 'palo-duro', at: 'palo-duro', label: 'Palo Duro Canyon', region: 'GP', event: 'The U.S. Army destroyed a Comanche and Kiowa camp and its horse herd, ending the Red River War', year: 1874 },
  { key: 'fort-davis', at: 'fort-davis', label: 'Fort Davis', region: 'MB', event: 'The army built a fort to guard the San Antonio–El Paso road; Buffalo Soldiers served here', year: 1854 },
  { key: 'spindletop', at: 'spindletop', label: 'Spindletop (Beaumont)', aliases: ['Spindletop', 'Beaumont'], region: 'CP', event: 'A gusher struck oil and started the Texas oil boom', year: 1901, side: 'above' },
];

const item = (p: Place, fill: string): PackItem => pin(p.key, p.at, p.label, fill, {
  aliases: p.aliases,
  facts: { ...(p.region ? { region: REGION_NAME[p.region] } : {}), ...(p.event ? { event: p.event, year: String(p.year) } : {}) },
  blurb: [p.label + '.', p.note, p.event ? `${p.year}: ${p.event}.` : ''].filter(Boolean).join(' '),
}, 9, p.side);

const cities = CITIES.map((p) => item(p, '#3949ab'));
const historic = HISTORIC.map((p) => item(p, '#c62828'));

const body: PackBody = {
  figure: baseFigure({ rivers: true }),
  items: [...cities, ...historic],
  templates: [
    { id: 'locate', title: 'Find it on the map', kind: 'locate', prompt: 'Click {label} on the map.', default: true },
    { id: 'name', title: 'Name the marked place', kind: 'name', prompt: 'Which place is marked on the map?', highlight: true },
    { id: 'where', title: 'Where it happened', kind: 'name', prompt: 'Where did this happen? {facts.event}.', default: true },
    { id: 'year', title: 'When it happened', kind: 'fact', fact: 'year', tolerance: 0, prompt: 'In what year? At {label}: {facts.event}.', highlight: true },
    { id: 'region-of', title: 'Which natural region', kind: 'fact', fact: 'region', choices: REGION_NAMES, prompt: 'Which natural region is {label} in?', highlight: true },
  ],
  subsets: [
    { id: 'historic', title: 'Historic sites', keys: historic.map((i) => i.key) },
    { id: 'cities', title: 'Cities', keys: cities.map((i) => i.key) },
    { id: 'all', title: 'Cities and historic sites', keys: [...cities, ...historic].map((i) => i.key) },
  ],
};
export default body;
