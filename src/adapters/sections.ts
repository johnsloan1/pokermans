import type { DB } from './storage/db';
import { nowIso } from './storage/db';
import { putUnit } from './storage/repo';
import { pagesOf, unitOfPage } from './ingest';
import { fnv1a } from './document/hash';
import { SPLIT_MIN_PAGES, unitHeadings } from '../domain/sources/review';
import type { AiProvider } from './ai/provider';
import type { Concept, Question, Unit } from '../domain/study/types';
import type { Source, SourcePage } from '../domain/sources/types';

/** Unit names the app made up itself: the first section may take them over. */
const PLACEHOLDER = new Set(['my first upload', 'added for you']);

type Found = { title: string; from: number; to: number }[];

/** Sections must run in order without gaps; small slips are closed, anything else is refused. */
export function tidySections(found: Found, pageCount: number): Found | null {
  const s = found.filter((x) => x.title && Number.isInteger(x.from) && Number.isInteger(x.to) && x.from >= 1 && x.to >= x.from).sort((a, b) => a.from - b.from);
  if (s.length < 2 || s[0].from > 3) return null;
  const out: Found = [];
  for (const [i, x] of s.entries()) {
    if (i && x.from <= s[i - 1].from) return null;
    out.push({ title: x.title, from: i ? x.from : 1, to: i + 1 < s.length ? s[i + 1].from - 1 : pageCount });
  }
  return out.some((x) => x.from > x.to) ? null : out;
}

/**
 * A long file that covers several units (a midterm packet) is sorted into those
 * units: each becomes a unit of the same subject, and the questions already made
 * move to the unit their page belongs to. Returns the unit names, or null if the
 * file is one unit. Done once per file.
 */
export async function splitIntoUnits(db: DB, sourceId: string, writer: AiProvider, signal?: AbortSignal): Promise<string[] | null> {
  const source = (await db.get('sources', sourceId)) as Source;
  const pages = await pagesOf(db, sourceId);
  if (source.sections || !writer.findSections || pages.length < SPLIT_MIN_PAGES || unitHeadings(pages).length < 2) return null;
  const found = tidySections(await writer.findSections(pages.map((p) => ({ index: p.index, text: p.text })), signal), pages[pages.length - 1].index);
  if (!found) return null;
  const home = (await db.get('units', source.unitId)) as Unit;
  const units = ((await db.getAll('units')) as Unit[]).filter((u) => u.subjectId === home.subjectId && !u.archived);
  const others = ((await db.getAll('sources')) as Source[]).some((s) => s.unitId === home.id && s.id !== sourceId);
  const sections: NonNullable<Source['sections']> = [];
  for (const [i, f] of found.entries()) {
    let unit = units.find((u) => u.name.trim().toLowerCase() === f.title.toLowerCase());
    if (!unit && i === 0 && !others && PLACEHOLDER.has(home.name.trim().toLowerCase())) {
      unit = { ...home, name: f.title, updatedAt: nowIso() };
      await db.put('units', unit);
    }
    if (!unit) {
      unit = await putUnit(db, home.subjectId, f.title, home.examDate);
      if (home.exams) { unit = { ...unit, exams: home.exams }; await db.put('units', unit); }
      units.push(unit);
    }
    sections.push({ unitId: unit.id, from: f.from, to: f.to });
  }
  await db.put('sources', { ...source, sections, updatedAt: nowIso() });
  await moveToSections(db, sourceId);
  return found.map((f) => f.title);
}

/** Moves this file's questions (and their topics) to the unit their page is in. */
async function moveToSections(db: DB, sourceId: string): Promise<void> {
  const source = (await db.get('sources', sourceId)) as Source;
  const pages = new Map((await pagesOf(db, sourceId)).map((p) => [p.id, p] as [string, SourcePage]));
  const tx = db.transaction(['questions', 'concepts'], 'readwrite');
  for (const q of (await tx.objectStore('questions').getAll()) as Question[]) {
    const page = q.sourceRefs.map((r) => pages.get(r.pageId)).find(Boolean);
    if (!page || q.unitId !== source.unitId) continue;
    const unitId = unitOfPage(source, page.index);
    if (unitId === q.unitId) continue;
    const conceptIds: string[] = [];
    for (const id of q.conceptIds) {
      const c = (await tx.objectStore('concepts').get(id)) as Concept | undefined;
      if (!c) continue;
      const next = { ...c, id: `con-${fnv1a(`${unitId}|${c.title.toLowerCase()}`)}`, unitId };
      if (!(await tx.objectStore('concepts').get(next.id))) await tx.objectStore('concepts').put(next);
      conceptIds.push(next.id);
    }
    await tx.objectStore('questions').put({ ...q, unitId, conceptIds });
  }
  await tx.done;
}
