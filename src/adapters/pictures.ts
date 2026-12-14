import type { DB } from './storage/db';
import { nowIso } from './storage/db';
import { addTrainingSet } from './storage/repo';
import { pagesOf, unitOfPage } from './ingest';
import type { Source } from '../domain/sources/types';
import type { Question, Subject, Unit } from '../domain/study/types';
import { loadPack, packInfo } from '../domain/training';
import { itemsToAdd, packsToAdd } from '../domain/training/match';
import { orderTemplateIds, studySet } from '../domain/training/study';

/**
 * Picture practice: Training Ground packs (maps, diagrams, timelines) inside a
 * normal unit. Uploads add the packs their pages cover, so they come up in
 * flashcards, quizzes, tests and review with the guide's own questions.
 */
export interface UnitPack { id: string; title: string; icon: string; /** Questions in play. */ count: number; questionIds: string[] }

const isPackQuestion = (q: Question, unitId: string) => q.unitId === unitId && q.origin.provider === 'training-ground' && !!q.figure;

/** The packs with questions in play in this unit. */
export function unitPacks(questions: Question[], unitId: string): UnitPack[] {
  const by = new Map<string, UnitPack>();
  for (const q of questions) {
    if (!isPackQuestion(q, unitId) || q.status !== 'approved') continue;
    const info = packInfo(q.figure!.packId);
    if (!info) continue;
    const p = by.get(info.id) ?? { id: info.id, title: info.title, icon: info.icon, count: 0, questionIds: [] };
    p.count++; p.questionIds.push(q.id);
    by.set(info.id, p);
  }
  return [...by.values()];
}

const guideText = async (db: DB, sourceId: string) => (await pagesOf(db, sourceId)).map((p) => p.text).join('\n');

/** The guide's text per unit: one entry, or one for each unit of a long file that covers several. */
async function textByUnit(db: DB, source: Source): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const p of await pagesOf(db, source.id)) { const u = unitOfPage(source, p.index); out.set(u, `${out.get(u) ?? ''}${p.text}\n`); }
  return out;
}

/**
 * Adds every pack this guide's pages clearly cover to its unit. Runs on the
 * device and sends nothing. Safe to run again. Packs the player took out of the
 * unit stay out. A pack that can't be downloaded is reported, never fatal.
 */
export async function addPicturesFor(db: DB, sourceId: string): Promise<{ packs: UnitPack[]; notes: string[] }> {
  const source = (await db.get('sources', sourceId)) as Source;
  const notes: string[] = [];
  const packs: UnitPack[] = [];
  for (const [unitId, text] of await textByUnit(db, source)) {
    const unit = (await db.get('units', unitId)) as Unit | undefined;
    const subject = unit ? ((await db.get('subjects', unit.subjectId)) as Subject | undefined) : undefined;
    const wanted = packsToAdd(text, subject?.name ?? '').filter((id) => !unit?.packsOff?.includes(id));
    for (const id of wanted) {
      try { await addPack(db, unitId, id, text, false); } catch { notes.push(`Couldn’t add ${packInfo(id)?.title ?? id} picture practice. Check the connection, then add it from the guide’s page.`); }
    }
    packs.push(...unitPacks((await db.getAll('questions')) as Question[], unitId).filter((p) => wanted.includes(p.id)));
  }
  return { packs, notes };
}

async function addPack(db: DB, unitId: string, packId: string, text: string, restore: boolean): Promise<number> {
  const pack = await loadPack(packId);
  const templates = [...pack.templates.filter((t) => t.default).map((t) => t.id), ...orderTemplateIds(pack)];
  return addTrainingSet(db, studySet(pack, templates, itemsToAdd(pack, text), unitId, nowIso()), restore);
}

async function setPackOff(db: DB, unitId: string, packId: string, off: boolean): Promise<void> {
  const u = (await db.get('units', unitId)) as Unit | undefined;
  if (!u) return;
  const rest = (u.packsOff ?? []).filter((x) => x !== packId);
  await db.put('units', { ...u, packsOff: off ? [...rest, packId] : rest, updatedAt: nowIso() });
}

/** One tap: add a suggested pack to the guide's unit (also brings back one that was taken out). */
export async function addPackFromGuide(db: DB, sourceId: string, packId: string): Promise<number> {
  const source = (await db.get('sources', sourceId)) as Source;
  const n = await addPack(db, source.unitId, packId, await guideText(db, sourceId), true);
  await setPackOff(db, source.unitId, packId, false);
  return n;
}

/** Takes a pack out of a unit. Questions are archived, so practice history stays; later uploads won't add it again. */
export async function removePack(db: DB, unitId: string, packId: string): Promise<number> {
  const mine = ((await db.getAll('questions')) as Question[]).filter((q) => isPackQuestion(q, unitId) && q.figure!.packId === packId && q.status !== 'archived');
  const tx = db.transaction('questions', 'readwrite');
  for (const q of mine) await tx.store.put({ ...q, status: 'archived', updatedAt: nowIso() });
  await tx.done;
  await setPackOff(db, unitId, packId, true);
  return mine.length;
}

/**
 * The order questions are offered for the first 5-card round: three from the
 * guide, then two picture cards, then the rest. Until three of the guide's own
 * are ready, only those are offered.
 */
export function withPictures(guideIds: string[], pictureIds: string[]): string[] {
  if (guideIds.length < 3) return guideIds;
  return [...guideIds.slice(0, 3), ...pictureIds.slice(0, 2), ...guideIds.slice(3), ...pictureIds.slice(2)];
}

/** Picture cards that work as flashcards, a different thing each where possible. */
export async function pictureCards(db: DB, packs: UnitPack[]): Promise<string[]> {
  const out: string[][] = [];
  for (const p of packs) {
    const qs = (await Promise.all(p.questionIds.map((id) => db.get('questions', id)))) as Question[];
    out.push(qs.filter((q) => q.mode === 'locate').map((q) => q.id));
  }
  // Packs take turns: the first card of each, then the second of each…
  const longest = Math.max(0, ...out.map((x) => x.length));
  return Array.from({ length: longest }, (_, i) => out.map((x) => x[i]).filter(Boolean)).flat();
}

export const describePacks = (packs: UnitPack[]): string => [...new Set(packs.map((p) => `${p.icon} ${p.title}`))].join(', ');
