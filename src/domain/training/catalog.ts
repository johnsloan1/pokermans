import type { PackBody, PackInfo, TrainingPack } from './types';

/**
 * Every Training Ground pack. Only this list ships with the app; each pack's
 * picture and data download the first time it is opened (one small file each).
 * Ids never change: saved study questions point at them.
 */
type Entry = PackInfo & { load: () => Promise<{ default: PackBody }> };

const STATES = 'Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio Oklahoma Oregon Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee Texas Utah Vermont Virginia Washington|West Virginia|Wisconsin Wyoming'
  // Two-word names sit between bars; single words are split on spaces.
  .split('|').flatMap((part) => (/^(New|North|South|West|Rhode) /.test(part) ? [part] : part.split(' '))).filter(Boolean);
const ELEMENT_NAMES = 'Hydrogen Helium Lithium Beryllium Boron Carbon Nitrogen Oxygen Fluorine Neon Sodium Magnesium Aluminum Silicon Phosphorus Sulfur Chlorine Argon Potassium Calcium Iron Copper Zinc Silver Gold Mercury Lead Uranium Iodine Bromine Nickel Tin'.split(' ');

export const PACKS: Entry[] = [
  // ---------- Social Studies ----------
  { id: 'us-states', title: 'US states & capitals', subject: 'Social Studies', topic: 'Geography', icon: '🗺️', noun: 'state',
    needs: ['state capital', 'fifty states', '50 states', 'united states map', 'us map', 'map of the united states', 'regions of the united states'],
    courses: ['Grade 8 US History', 'Grade 6–7 Geography', 'US Government'],
    blurb: 'A map of the 50 states. Find each state, name it, and learn its capital.',
    // Not "capital of": "the capital of South Vietnam" is history, not a states unit.
    keywords: ['state capital', 'capitals', 'fifty states', '50 states', 'united states map', 'us map', 'regions of the united states'],
    terms: STATES, needsUnless: 10, load: () => import('./packs/usStates') },
  { id: 'texas-regions', title: 'Texas natural regions', subject: 'Social Studies', topic: 'Texas History', icon: '🤠', noun: 'region',
    needs: ['texas'],
    courses: ['Grade 7 Texas History', 'Grade 4 Texas'],
    blurb: 'The four natural regions of Texas and their subregions, landforms, cities and ways of life.',
    keywords: ['natural regions', 'regions of texas', 'coastal plains', 'north central plains', 'great plains', 'mountains and basins', 'edwards plateau', 'llano estacado', 'piney woods', 'big bend', 'balcones', 'caprock'],
    load: () => import('./packs/texasRegions') },
  { id: 'texas-places', title: 'Texas cities & historic sites', subject: 'Social Studies', topic: 'Texas History', icon: '📍', noun: 'place',
    needs: ['texas'],
    courses: ['Grade 7 Texas History'],
    blurb: 'Where Texas history happened: the Alamo, Goliad, San Jacinto, Spindletop and more, plus the major cities.',
    keywords: ['alamo', 'goliad', 'gonzales', 'san jacinto', 'washington-on-the-brazos', 'spindletop', 'san felipe', 'nacogdoches', 'adobe walls', 'palo duro', 'juneteenth', 'velasco', 'texas revolution'],
    load: () => import('./packs/texasPlaces') },
  { id: 'texas-rivers', title: 'Texas rivers', subject: 'Social Studies', topic: 'Texas History', icon: '🏞️', noun: 'river',
    needs: ['texas'],
    courses: ['Grade 7 Texas History', 'Grade 4 Texas'],
    blurb: 'The Rio Grande, Red, Sabine, Brazos, Colorado and the other big rivers of Texas.',
    keywords: ['rio grande', 'red river', 'sabine', 'brazos', 'colorado river', 'trinity river', 'nueces', 'pecos', 'rivers of texas', 'canadian river', 'guadalupe river'],
    load: () => import('./packs/texasRivers') },
  { id: 'texas-native', title: 'American Indians of Texas', subject: 'Social Studies', topic: 'Texas History', icon: '🏕️', noun: 'group',
    needs: ['texas'],
    courses: ['Grade 7 Texas History', 'Grade 4 Texas'],
    blurb: 'Where the Caddo, Karankawa, Comanche, Apache, Jumano and other groups lived, and how they lived.',
    keywords: ['caddo', 'karankawa', 'comanche', 'apache', 'jumano', 'coahuiltecan', 'tonkawa', 'wichita', 'atakapa', 'kiowa', 'culture region', 'american indians', 'native americans'],
    load: () => import('./packs/texasNative') },

  { id: 'texas-six-flags', title: 'Six Flags over Texas', subject: 'Social Studies', topic: 'Texas History', icon: '🚩', noun: 'flag',
    needs: ['texas'],
    courses: ['Grade 7 Texas History', 'Grade 4 Texas'],
    blurb: 'Spain, France, Mexico, the Republic, the Confederacy and the United States, on a timeline.',
    keywords: ['six flags', 'flags over texas', 'republic of texas', 'confederacy', 'la salle', 'fort st. louis', 'annexation'],
    load: () => import('./packs/texasSixFlags') },
  { id: 'texas-eras', title: 'Eras of Texas history', subject: 'Social Studies', topic: 'Texas History', icon: '📜', noun: 'era',
    needs: ['texas'],
    courses: ['Grade 7 Texas History'],
    blurb: 'The twelve eras from Natural Texas to Contemporary Texas, in order, with what happened in each.',
    keywords: ['era', 'age of contact', 'spanish colonial', 'mexican national', 'early statehood', 'reconstruction', 'age of oil', 'cotton, cattle', 'contemporary texas', 'great depression'],
    load: () => import('./packs/texasEras') },
  { id: 'texas-revolution', title: 'Texas Revolution timeline', subject: 'Social Studies', topic: 'Texas History', icon: '⚔️', noun: 'event',
    needs: ['texas'],
    courses: ['Grade 7 Texas History', 'Grade 4 Texas'],
    blurb: 'From Gonzales to San Jacinto and Velasco: the events of 1835–1836 in order.',
    keywords: ['texas revolution', 'alamo', 'goliad', 'san jacinto', 'gonzales', 'consultation', 'declaration of independence', 'runaway scrape', 'santa anna', 'sam houston', 'velasco', 'travis'],
    load: () => import('./packs/texasRevolution') },

  // ---------- Science ----------
  { id: 'periodic-table', title: 'Periodic table', subject: 'Science', topic: 'Matter & chemistry', icon: '⚗️', noun: 'element',
    courses: ['Grade 8 Science', 'Chemistry', 'IPC'],
    blurb: 'Find elements by name, symbol and number, and learn their mass, state, family and more.',
    keywords: ['periodic table', 'element', 'atomic number', 'symbol', 'noble gas', 'halogen', 'alkali', 'metalloid', 'valence', 'atomic mass'],
    terms: ELEMENT_NAMES, load: () => import('./packs/periodicTable') },
  { id: 'animal-cell', title: 'Animal cell', subject: 'Science', topic: 'Life science', icon: '🦠', noun: 'organelle',
    courses: ['Grade 7 Science', 'Biology'],
    blurb: 'Point to each organelle and name it: nucleus, mitochondria, ER, Golgi and more.',
    keywords: ['organelle', 'animal cell', 'cell membrane', 'mitochondria', 'mitochondrion', 'nucleus', 'golgi', 'endoplasmic reticulum', 'ribosome', 'lysosome', 'cytoplasm', 'vacuole'],
    load: () => import('./packs/animalCell') },
  { id: 'plant-cell', title: 'Plant cell', subject: 'Science', topic: 'Life science', icon: '🌱', noun: 'part',
    courses: ['Grade 7 Science', 'Biology'],
    blurb: 'Cell wall, chloroplasts, the big central vacuole and the parts plant and animal cells share.',
    keywords: ['plant cell', 'cell wall', 'chloroplast', 'central vacuole', 'organelle', 'plant and animal cells'],
    load: () => import('./packs/plantCell') },
  { id: 'human-body', title: 'Human body organs', subject: 'Science', topic: 'Life science', icon: '🫀', noun: 'organ',
    courses: ['Grade 7 Science', 'Biology', 'Health'],
    blurb: 'Find the brain, heart, lungs, stomach, intestines, kidneys and more, and their body systems.',
    keywords: ['body system', 'organ system', 'digestive system', 'circulatory system', 'respiratory system', 'nervous system', 'excretory system', 'small intestine', 'esophagus', 'kidney'],
    load: () => import('./packs/humanBody') },
  { id: 'food-web', title: 'Food webs and energy pyramids', subject: 'Science', topic: 'Life science', icon: '🦊', noun: 'living thing',
    courses: ['Grade 6 Science', 'Grade 7 Science', 'Biology'],
    blurb: 'Producers, consumers and decomposers, who eats whom, and the 10% rule.',
    keywords: ['food web', 'food chain', 'energy pyramid', 'producer', 'primary consumer', 'secondary consumer', 'tertiary consumer', 'decomposer', 'trophic level', 'herbivore', 'carnivore'],
    load: () => import('./packs/foodWeb') },
  { id: 'flower-parts', title: 'Parts of a flower', subject: 'Science', topic: 'Life science', icon: '🌸', noun: 'part',
    courses: ['Grade 6 Science', 'Grade 7 Science', 'Biology'],
    blurb: 'Petal, sepal, stamen (anther and filament), pistil (stigma, style, ovary) and ovules.',
    keywords: ['flower', 'stamen', 'pistil', 'anther', 'stigma', 'ovary', 'sepal', 'petal', 'pollination', 'filament', 'ovule'],
    load: () => import('./packs/flowerParts') },
  { id: 'atom-parts', title: 'Parts of an atom', subject: 'Science', topic: 'Physical science', icon: '⚛️', noun: 'part',
    courses: ['Grade 8 Science', 'Chemistry', 'IPC'],
    blurb: 'Protons, neutrons, electrons, the nucleus and energy levels: where they are and their charges.',
    keywords: ['atom', 'proton', 'neutron', 'electron', 'nucleus', 'subatomic', 'energy level', 'electron cloud'],
    load: () => import('./packs/atomParts') },
  { id: 'bohr-models', title: 'Bohr models (H to Ca)', subject: 'Science', topic: 'Physical science', icon: '🎯', noun: 'atom',
    courses: ['Grade 8 Science', 'Chemistry', 'IPC'],
    blurb: 'Bohr models of the first 20 elements: count protons, shells and valence electrons.',
    keywords: ['bohr model', 'valence electron', 'electron shell', 'energy level', 'atomic number', 'protons', 'neutrons'],
    terms: ['hydrogen', 'helium', 'lithium', 'carbon', 'nitrogen', 'oxygen', 'sodium', 'magnesium', 'chlorine', 'calcium'],
    load: () => import('./packs/bohrModels') },
  { id: 'lab-equipment', title: 'Lab equipment', subject: 'Science', topic: 'Physical science', icon: '🧪', noun: 'tool',
    courses: ['Grade 6 Science', 'Grade 7 Science', 'Grade 8 Science'],
    blurb: 'Beakers, flasks, graduated cylinders, balances and more: what each one is for and what it measures.',
    keywords: ['lab equipment', 'lab safety', 'graduated cylinder', 'beaker', 'triple beam balance', 'erlenmeyer', 'test tube', 'spring scale', 'thermometer', 'hot plate'],
    load: () => import('./packs/labEquipment') },
  { id: 'earth-layers', title: 'Layers of the Earth', subject: 'Science', topic: 'Earth and space', icon: '🌍', noun: 'layer',
    courses: ['Grade 6 Science', 'Grade 7 Science'],
    blurb: 'Crust, mantle, outer and inner core, plus the lithosphere and asthenosphere.',
    keywords: ['crust', 'mantle', 'outer core', 'inner core', 'lithosphere', 'asthenosphere', 'layers of the earth', "earth's layers"],
    load: () => import('./packs/earthLayers') },
  { id: 'plate-boundaries', title: 'Plate boundaries', subject: 'Science', topic: 'Earth and space', icon: '🌋', noun: 'feature',
    courses: ['Grade 7 Science', 'Grade 8 Science'],
    blurb: 'Divergent, convergent and transform boundaries and what forms at each.',
    keywords: ['plate tectonics', 'tectonic plate', 'divergent', 'convergent', 'transform', 'subduction', 'trench', 'mid-ocean ridge', 'fault', 'plate boundary'],
    load: () => import('./packs/plateBoundaries') },
  { id: 'rock-cycle', title: 'The rock cycle', subject: 'Science', topic: 'Earth and space', icon: '🪨', noun: 'step',
    courses: ['Grade 6 Science', 'Grade 7 Science'],
    blurb: 'Igneous, sedimentary and metamorphic rock and the processes that turn one into another.',
    keywords: ['rock cycle', 'igneous', 'sedimentary', 'metamorphic', 'magma', 'weathering', 'erosion', 'compaction', 'cementation', 'sediment'],
    load: () => import('./packs/rockCycle') },
  { id: 'water-cycle', title: 'The water cycle', subject: 'Science', topic: 'Earth and space', icon: '💧', noun: 'step',
    courses: ['Grade 6 Science', 'Grade 8 Science'],
    blurb: 'Evaporation, condensation, precipitation, runoff, infiltration and more.',
    keywords: ['water cycle', 'evaporation', 'condensation', 'precipitation', 'transpiration', 'runoff', 'infiltration', 'groundwater'],
    load: () => import('./packs/waterCycle') },
  { id: 'solar-system', title: 'The solar system', subject: 'Science', topic: 'Earth and space', icon: '🪐', noun: 'planet',
    courses: ['Grade 6 Science', 'Grade 8 Science'],
    blurb: 'The planets in order, rocky planets and giants, and the asteroid belt.',
    keywords: ['solar system', 'planet', 'mercury', 'venus', 'jupiter', 'saturn', 'uranus', 'neptune', 'asteroid belt', 'gas giant', 'terrestrial planet'],
    load: () => import('./packs/solarSystem') },
  { id: 'moon-phases', title: 'Phases of the Moon', subject: 'Science', topic: 'Earth and space', icon: '🌓', noun: 'phase',
    courses: ['Grade 8 Science'],
    blurb: 'New, crescent, quarter, gibbous and full: what each looks like and the order they come in.',
    keywords: ['moon phase', 'lunar', 'waxing', 'waning', 'crescent', 'gibbous', 'first quarter', 'third quarter', 'full moon', 'new moon'],
    load: () => import('./packs/moonPhases') },
  // ---------- Math ----------
  { id: 'coordinate-plane', title: 'The coordinate plane', subject: 'Math', topic: 'Graphing', icon: '📍', noun: 'point',
    courses: ['Grade 6 Math', 'Grade 7 Math', 'Grade 8 Math', 'Algebra I'],
    blurb: 'Plot and read ordered pairs, name the quadrants, axes and origin.',
    keywords: ['coordinate plane', 'ordered pair', 'quadrant', 'x-axis', 'y-axis', 'origin', 'coordinates', 'plot the point', 'graph the point'],
    load: () => import('./packs/coordinatePlane') },
  { id: 'number-line', title: 'The number line', subject: 'Math', topic: 'Numbers', icon: '📏', noun: 'point',
    courses: ['Grade 6 Math', 'Grade 7 Math'],
    blurb: 'Read and find decimals, fractions and negatives, plus absolute value and opposites.',
    keywords: ['number line', 'absolute value', 'opposite', 'integers', 'negative numbers', 'rational numbers'],
    load: () => import('./packs/numberLine') },
  { id: 'slope', title: 'Slope from a graph', subject: 'Math', topic: 'Graphing', icon: '📈', noun: 'line',
    courses: ['Grade 8 Math', 'Algebra I'],
    blurb: 'Rise over run: positive, negative, zero and undefined slopes, and y-intercepts.',
    keywords: ['slope', 'rise over run', 'y-intercept', 'rate of change', 'linear', 'slope-intercept', 'y = mx + b'],
    load: () => import('./packs/slope') },
  { id: 'angles', title: 'Angles', subject: 'Math', topic: 'Geometry', icon: '📐', noun: 'angle',
    courses: ['Grade 4 Math', 'Grade 7 Math', 'Geometry'],
    blurb: 'Acute, right, obtuse and straight angles, estimating degrees, complements and supplements.',
    keywords: ['acute', 'obtuse', 'right angle', 'straight angle', 'complementary', 'supplementary', 'protractor', 'degrees', 'angle measure'],
    load: () => import('./packs/angles') },
  { id: 'shapes-2d', title: '2D shapes', subject: 'Math', topic: 'Geometry', icon: '🔷', noun: 'shape',
    courses: ['Grade 6 Math', 'Grade 7 Math', 'Geometry'],
    blurb: 'Triangles, quadrilaterals (square, rhombus, trapezoid…) and polygons by number of sides.',
    keywords: ['polygon', 'quadrilateral', 'parallelogram', 'trapezoid', 'rhombus', 'pentagon', 'hexagon', 'octagon'],
    load: () => import('./packs/shapes2d') },
  { id: 'shapes-3d', title: '3D shapes and nets', subject: 'Math', topic: 'Geometry', icon: '🧊', noun: 'solid',
    courses: ['Grade 6 Math', 'Grade 7 Math', 'Grade 8 Math', 'Geometry'],
    blurb: 'Prisms, pyramids, cylinders, cones and spheres: faces, edges, vertices, and which net folds into which.',
    keywords: ['prism', 'pyramid', 'cylinder', 'cone', 'sphere', 'net', 'faces', 'edges', 'vertices', 'surface area', 'three-dimensional'],
    load: () => import('./packs/shapes3d') },
  { id: 'circle-parts', title: 'Parts of a circle', subject: 'Math', topic: 'Geometry', icon: '⭕', noun: 'part',
    courses: ['Grade 7 Math', 'Geometry'],
    blurb: 'Center, radius, diameter, chord, arc, sector, tangent and circumference.',
    keywords: ['radius', 'diameter', 'circumference', 'chord', 'arc', 'sector', 'tangent', 'circle', 'pi'],
    load: () => import('./packs/circleParts') },
  { id: 'transformations', title: 'Transformations', subject: 'Math', topic: 'Geometry', icon: '🔄', noun: 'figure',
    courses: ['Grade 8 Math', 'Geometry'],
    blurb: 'Translations, reflections, rotations and dilations on a grid.',
    keywords: ['transformation', 'translation', 'reflection', 'rotation', 'dilation', 'congruent', 'similar', 'scale factor', 'image', 'pre-image'],
    load: () => import('./packs/transformations') },
];

export const packInfo = (id: string): Entry | undefined => PACKS.find((p) => p.id === id);

const cache = new Map<string, Promise<TrainingPack>>();
const loaded = new Map<string, TrainingPack>();

/** Downloads a pack the first time (then it's kept). */
export function loadPack(id: string): Promise<TrainingPack> {
  const info = packInfo(id);
  if (!info) return Promise.reject(new Error(`No Training Ground pack "${id}".`));
  let p = cache.get(id);
  if (!p) {
    const { load, ...meta } = info;
    p = load().then((m) => { const pack = { ...meta, ...m.default }; loaded.set(id, pack); return pack; });
    p.catch(() => cache.delete(id)); // let a later visit try again
    cache.set(id, p);
  }
  return p;
}

/** The pack if it's already downloaded. */
export const loadedPack = (id: string): TrainingPack | undefined => loaded.get(id);

/**
 * Subject cards: achievement cards earned by finishing practice on every pack
 * in a group. `id` matches the card's `achievement.id` (ACH-002 to ACH-010).
 */
export interface SubjectGroup { id: string; title: string; packs: string[] }
const byTopic = (...topics: string[]) => PACKS.filter((p) => topics.includes(p.topic)).map((p) => p.id);
const SPACE = ['solar-system', 'moon-phases'];
export const SUBJECT_GROUPS: SubjectGroup[] = [
  { id: 'tg-geography', title: 'Geography', packs: byTopic('Geography') },
  { id: 'tg-texas', title: 'Texas History', packs: byTopic('Texas History') },
  { id: 'tg-life', title: 'Life science', packs: byTopic('Life science') },
  { id: 'tg-chemistry', title: 'Chemistry and the lab', packs: byTopic('Matter & chemistry', 'Physical science') },
  { id: 'tg-earth', title: 'Earth science', packs: byTopic('Earth and space').filter((id) => !SPACE.includes(id)) },
  { id: 'tg-space', title: 'Space', packs: SPACE },
  { id: 'tg-graphing', title: 'Graphing and numbers', packs: byTopic('Graphing', 'Numbers') },
  { id: 'tg-geometry', title: 'Geometry', packs: byTopic('Geometry') },
  { id: 'tg-graduate', title: 'Every subject', packs: PACKS.map((p) => p.id) },
];
