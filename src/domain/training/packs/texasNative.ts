import type { PackBody, PackItem } from '../types';
import type { TxPoint } from './texasMap';
import { baseFigure, pt } from './texasBase';

type Culture = 'Southeastern' | 'Gulf' | 'Plains' | 'Pueblo';
const CULTURE_FILL: Record<Culture, string> = { Southeastern: '#7cb342', Gulf: '#ab47bc', Plains: '#ffb300', Pueblo: '#d4855a' };

/** [key, name, where, culture, size (rx, ry), description] */
const GROUPS: [string, string, TxPoint, Culture, number, number, string][] = [
  ['caddo', 'Caddo', 'grp-caddo', 'Southeastern', 70, 60, 'Farmers of the East Texas forests who lived in villages of tall, beehive-shaped grass houses. Their word "taysha" (friend) gave Texas its name.'],
  ['atakapa', 'Atakapa', 'grp-atakapa', 'Gulf', 45, 38, 'Hunter-gatherers of the swamps and coast near Louisiana who fished and gathered shellfish.'],
  ['karankawa', 'Karankawa', 'grp-karankawa', 'Gulf', 70, 40, 'Coastal people who moved with the seasons by dugout canoe; they met Cabeza de Vaca after his shipwreck.'],
  ['coahuiltecan', 'Coahuiltecan', 'grp-coahuiltecan', 'Gulf', 85, 60, 'Many small bands of South Texas hunter-gatherers who ate whatever the dry brush country offered.'],
  ['tonkawa', 'Tonkawa', 'grp-tonkawa', 'Plains', 55, 45, 'Hunter-gatherers of Central Texas who hunted buffalo and later scouted for the Texas Rangers.'],
  ['wichita', 'Wichita', 'grp-wichita', 'Plains', 65, 40, 'Farmers and hunters near the Red River who lived in grass houses and traded with the French.'],
  ['comanche', 'Comanche', 'grp-comanche', 'Plains', 110, 85, 'Expert horse riders and buffalo hunters who controlled a huge part of the southern Plains.'],
  ['apache', 'Apache', 'grp-apache', 'Plains', 75, 50, 'Buffalo hunters, like the Lipan band, who were pushed south into the Hill Country by the Comanche.'],
  ['kiowa', 'Kiowa', 'grp-kiowa', 'Plains', 75, 45, 'Plains buffalo hunters of the Panhandle and allies of the Comanche.'],
  ['jumano', 'Jumano', 'grp-jumano', 'Pueblo', 70, 50, 'Farmers and traders along the Rio Grande who lived in flat-roofed adobe houses.'],
];

const items: PackItem[] = GROUPS.map(([key, label, at, culture, rx, ry, desc]) => {
  const [cx, cy] = pt(at);
  return {
    key, label, fill: CULTURE_FILL[culture], stroke: '#5d4e75',
    region: [{ kind: 'ellipse', cx, cy, rx, ry }],
    tag: { x: cx, y: cy + 6, text: label, size: 17, anchor: 'middle', weight: 700, label: true },
    facts: { culture, desc }, blurb: `${label} (${culture} culture). ${desc}`,
  };
});

const body: PackBody = {
  popup: ['{label} ({facts.culture})'],
  figure: {
    ...baseFigure(),
    texts: [...(baseFigure().texts ?? []), { x: 20, y: 30, text: 'Colors show culture regions: Southeastern (green), Gulf (purple), Plains (gold), Pueblo (brown). Areas are approximate.', size: 14 }],
  },
  items,
  templates: [
    { id: 'locate', title: 'Where they lived', kind: 'locate', prompt: 'Click where the {label} lived.', default: true },
    { id: 'name', title: 'Name the group', kind: 'name', prompt: 'Which group lived in the highlighted area?', highlight: true, default: true },
    { id: 'culture', title: 'Culture region', kind: 'fact', fact: 'culture', choices: ['Southeastern', 'Gulf', 'Plains', 'Pueblo'], prompt: 'Which culture region did the {label} belong to?', default: true },
    { id: 'describe', title: 'From a description', kind: 'name', prompt: 'Which group is this? {facts.desc}' },
  ],
};
export default body;
