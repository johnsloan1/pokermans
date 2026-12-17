import type { PackInfo, TrainingPack } from './types';
import { detectPacks } from './index';

/**
 * Which Training Ground packs to put into a unit on their own after an upload.
 * Stricter than detectPacks (which only suggests): a wrong pack here would put
 * questions the player never asked for into their study rounds.
 */
export const MAX_AUTO_PACKS = 5;

/** Course types a subject's name points to. null = can't tell (allow any). [] = none of the packs fit. */
export function packSubjectsFor(subjectName: string): PackInfo['subject'][] | null {
  const s = subjectName.toLowerCase();
  const out: PackInfo['subject'][] = [];
  if (/\b(math|maths|mathematics|algebra|geometry|calculus|statistics)\b/.test(s)) out.push('Math');
  if (/\b(science|biology|chemistry|physics|ipc|astronomy|anatomy)\b/.test(s)) out.push('Science');
  if (/\b(history|social|geography|government|civics|texas)\b/.test(s)) out.push('Social Studies');
  if (out.length) return out;
  if (/\b(english|ela|reading|writing|literature|language|spanish|french|german|latin|art|music)\b/.test(s)) return [];
  return null;
}

const wordRe = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?(?![\\p{L}\\p{N}])`, 'gu');
const flat = (text: string) => text.toLowerCase().replace(/\s+/g, ' ');
const times = (t: string, w: string) => t.match(wordRe(w))?.length ?? 0;

/** Packs this material clearly covers, best match first. */
export function packsToAdd(text: string, subjectName: string): string[] {
  const t = flat(text);
  const allowed = packSubjectsFor(subjectName);
  return detectPacks(text).filter(({ pack }) => {
    if (allowed && !allowed.includes(pack.subject)) return false;
    const kw = pack.keywords.filter((k) => times(t, k) > 0);
    const terms = (pack.terms ?? []).filter((k) => times(t, k) > 0).length;
    // Words like "image" or "origin" mean little alone; a phrase like "cell wall" means a lot.
    const phrase = kw.some((k) => /[\s-]/.test(k));
    if (!(terms >= 8 || kw.length >= 3 || (phrase && (kw.length >= 2 || terms >= 2)))) return false;
    // A Texas pack needs Texas, and the states pack needs states: in long material, more than in passing.
    if (pack.needs && terms < (pack.needsUnless ?? 5)) {
      const n = pack.needs.reduce((sum, w) => sum + times(`${t} ${subjectName.toLowerCase()}`, w), 0);
      if (n < (t.length > 3000 ? 3 : 1)) return false;
    }
    return true;
  }).slice(0, MAX_AUTO_PACKS).map(({ pack }) => pack.id);
}

/** Packs bigger than this are cut down to what the material names. */
const BIG_PACK = 15;

/**
 * The items to practice. Small pictures are learned whole. Big ones (50 states,
 * 118 elements) use what the guide names, if it names enough to be a list;
 * otherwise the pack's usual starting set.
 */
export function itemsToAdd(pack: TrainingPack, text: string): string[] | undefined {
  const usual = pack.subsets?.[0]?.keys;
  if (pack.items.length <= BIG_PACK) return undefined;
  const t = flat(text);
  if (/\b(50|fifty) (us |u\.s\. |united )?states\b/.test(t) && pack.id === 'us-states') return usual;
  // Short codes (TX, In) look like ordinary words, so only full names count.
  const named = pack.items.filter((i) => [i.label, ...(i.aliases ?? [])].some((n) => n.length > 3 && times(t, n) > 0)).map((i) => i.key);
  return named.length >= 5 ? named : usual;
}
