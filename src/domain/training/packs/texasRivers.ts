import type { PackBody, PackItem } from '../types';
import { TX } from './texasMap';
import { baseFigure } from './texasBase';

type R = keyof typeof TX.rivers;
/** [key, name, facts] */
const RIVERS: [R, string, Record<string, string>, string][] = [
  ['rio-grande', 'Rio Grande', { border: 'Mexico', city: 'El Paso' }, 'Forms the whole border with Mexico, from El Paso to the Gulf. Called the Río Bravo in Mexico.'],
  ['red', 'Red River', { border: 'Oklahoma' }, 'Forms most of the northern border with Oklahoma; named for its reddish water.'],
  ['sabine', 'Sabine River', { border: 'Louisiana' }, 'Forms much of the eastern border with Louisiana.'],
  ['pecos', 'Pecos River', {}, 'Flows down from New Mexico into the Rio Grande; "west of the Pecos" meant the wild frontier.'],
  ['colorado', 'Colorado River', { city: 'Austin' }, 'Starts on the Llano Estacado and runs through Austin to Matagorda Bay; the longest river entirely in Texas.'],
  ['brazos', 'Brazos River', { city: 'Waco' }, 'Runs past Waco and Washington-on-the-Brazos to the Gulf; Austin’s colony grew along it.'],
  ['trinity', 'Trinity River', { city: 'Dallas' }, 'Flows through Dallas and Fort Worth down to Galveston Bay.'],
  ['nueces', 'Nueces River', { city: 'Corpus Christi' }, 'Reaches the Gulf at Corpus Christi. Mexico said Texas ended here, not at the Rio Grande, which helped start the U.S.–Mexican War.'],
  ['guadalupe', 'Guadalupe River', { city: 'Gonzales' }, 'Runs from the Hill Country past Gonzales to San Antonio Bay.'],
  ['canadian', 'Canadian River', { city: 'Amarillo' }, 'Crosses the Panhandle north of Amarillo.'],
];

const items: PackItem[] = RIVERS.map(([key, label, facts, blurb]) => ({
  key, label, facts, blurb, aliases: [label.replace(/ River$/, '')],
  region: [{ kind: 'path', d: TX.rivers[key], line: 9 }], stroke: '#1e6fd9',
}));

const fig = baseFigure();
const body: PackBody = {
  figure: fig,
  items,
  templates: [
    { id: 'locate', title: 'Find the river', kind: 'locate', prompt: 'Click the {label}.', default: true },
    { id: 'name', title: 'Name the highlighted river', kind: 'name', prompt: 'Which river is highlighted?', highlight: true, default: true },
    { id: 'border', title: 'Border rivers', kind: 'name', prompt: 'Which river forms the border between Texas and {facts.border}?' },
    { id: 'city', title: 'River and city', kind: 'name', prompt: 'Which river flows by {facts.city}?' },
  ],
};
export default body;
