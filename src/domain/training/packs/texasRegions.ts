import type { PackBody, PackItem } from '../types';
import { TX, type TxPoint } from './texasMap';
import { REGION_FILL, REGION_NAME, REGION_NAMES, baseFigure, pin, pt, type RegionKey } from './texasBase';

const DESC: Record<RegionKey, string> = {
  CP: 'The largest region: pine forests in the east, rich prairie farmland, the Gulf coast and most of the people.',
  NC: 'Rolling hills and prairies between the Coastal Plains and the Caprock, with ranches, farms and the Fort Worth area.',
  GP: 'High, flat land: the Panhandle and the Llano Estacado in the north and the Edwards Plateau in the south.',
  MB: 'The dry far west of mountains, desert basins and Big Bend, with the highest point in Texas, Guadalupe Peak.',
};
const LABEL_AT: Record<RegionKey, TxPoint> = { MB: 'lbl-MB', GP: 'lbl-GP', NC: 'lbl-NC', CP: 'lbl-CP' };

const regions: PackItem[] = (['CP', 'NC', 'GP', 'MB'] as RegionKey[]).map((r) => {
  const [x, y] = pt(LABEL_AT[r]);
  return {
    key: r, label: REGION_NAME[r], fill: REGION_FILL[r], aliases: [REGION_NAME[r].replace(' and ', ' & '), REGION_NAME[r].replace(/s$/, '')],
    region: [{ kind: 'path', d: TX.regions[r].d }],
    tag: { x, y, text: REGION_NAME[r], size: 20, anchor: 'middle', weight: 700, label: true },
    facts: { desc: DESC[r] }, blurb: DESC[r],
  };
});

/** Subregions, shown as dots: [key, point, name, region, description, other names] */
const SUBS: [string, TxPoint, string, RegionKey, string, string[]?][] = [
  ['piney-woods', 'sub-piney-woods', 'Piney Woods', 'CP', 'Thick pine forests of East Texas; lumber is a big industry.'],
  ['post-oak', 'sub-post-oak', 'Post Oak Belt', 'CP', 'Mixed oak woods and farmland between the Piney Woods and the Blackland Prairie.', ['Post Oak Savannah']],
  ['blackland', 'sub-blackland', 'Blackland Prairie', 'CP', 'Rich, dark soil that once grew much of the Texas cotton crop; Dallas sits on it.'],
  ['gulf-coastal', 'sub-gulf-coastal', 'Gulf Coastal Plains', 'CP', 'Flat, wet land along the Gulf with ports, refineries, rice and cattle.', ['Gulf Coast Plains']],
  ['south-texas', 'sub-south-texas', 'South Texas Plains', 'CP', 'Dry, thorny scrubland between San Antonio and the Rio Grande, home of the first big cattle ranches.', ['Rio Grande Plain', 'Brush Country']],
  ['cross-timbers', 'sub-cross-timbers', 'Cross Timbers', 'NC', 'Bands of oak forest crossing the prairie west of Dallas–Fort Worth.'],
  ['grand-prairie', 'sub-grand-prairie', 'Grand Prairie', 'NC', 'Grassland between the two strips of the Cross Timbers.'],
  ['rolling-plains', 'sub-rolling-plains', 'Rolling Plains', 'NC', 'Low rolling hills below the Caprock, with wheat, cotton and ranches.'],
  ['llano-estacado', 'sub-llano-estacado', 'Llano Estacado', 'GP', 'The "staked plains": very flat, high, treeless land in the Panhandle, farmed with water from the Ogallala Aquifer.', ['High Plains']],
  ['caprock', 'sub-caprock', 'Caprock Escarpment', 'GP', 'The steep cliff that marks the eastern edge of the Llano Estacado.', ['Caprock']],
  ['edwards-plateau', 'sub-edwards-plateau', 'Edwards Plateau', 'GP', 'Rolling limestone hills of springs and ranches, ending at the Balcones Escarpment.', ['Hill Country']],
  ['llano-basin', 'sub-llano-basin', 'Llano Basin', 'GP', 'A low bowl of old granite and lakes in the middle of the Hill Country.', ['Central Mineral Region']],
  ['big-bend', 'sub-big-bend', 'Big Bend', 'MB', 'Where the Rio Grande makes a big turn; a national park of desert, canyons and mountains.'],
  ['guadalupe-mtns', 'sub-guadalupe-mtns', 'Guadalupe Mountains', 'MB', 'Mountains on the New Mexico line with Guadalupe Peak, the highest point in Texas.'],
  ['davis-mtns', 'sub-davis-mtns', 'Davis Mountains', 'MB', 'Cool, green mountains with Fort Davis and the McDonald Observatory.'],
];

const subs: PackItem[] = SUBS.map(([key, at, label, r, desc, aliases]) =>
  pin(key, at, label, '#5c4b8a', { aliases, facts: { region: REGION_NAME[r], desc }, blurb: `${label}: part of the ${REGION_NAME[r]}. ${desc}` }, 8));

const body: PackBody = {
  figure: { ...baseFigure({ strongRegions: true }), background: baseFigure().background!.slice(0, 1) },
  items: [...regions, ...subs],
  templates: [
    { id: 'locate', title: 'Find it on the map', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the highlighted area', kind: 'name', prompt: 'What is the highlighted part of Texas called?', highlight: true, default: true },
    { id: 'region-of', title: 'Which region it is in', kind: 'fact', fact: 'region', choices: REGION_NAMES, prompt: 'Which natural region is the {label} in?', highlight: true, default: true },
    { id: 'describe', title: 'From a description', kind: 'name', prompt: 'Which part of Texas is this? {facts.desc}' },
  ],
  subsets: [
    { id: 'all', title: 'Regions and subregions', keys: [...regions, ...subs].map((i) => i.key) },
    { id: 'regions', title: 'The four regions', keys: regions.map((i) => i.key) },
    { id: 'subregions', title: 'Subregions', keys: subs.map((i) => i.key) },
  ],
};
export default body;
