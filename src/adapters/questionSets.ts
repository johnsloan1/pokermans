import type { DB } from './storage/db';
import { nowIso } from './storage/db';
import * as repo from './storage/repo';
import { createSource, findSourceByChecksum, pagesOf, unitOfPage, type NewPage } from './ingest';
import { fnv1a, sha256Hex } from './document/hash';
import { addPicturesFor, pictureCards, withPictures, type UnitPack } from './pictures';
import { normalizeAnswer } from '../domain/study/grading';
import type { QuestionSet } from '../domain/study/questionSet';
import type { Question, Subject, Unit } from '../domain/study/types';
import type { Source } from '../domain/sources/types';

export interface SetResult {
  sourceId: string;
  added: number;
  /** Questions from an earlier copy of this set whose answer was corrected. */
  updated: number;
  units: string[];
  pictures: UnitPack[];
  /** Questions to start a first round with. */
  startWith: string[];
}

const PROVIDER = 'question-set';
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function imageBlob(dataUrl: string): Promise<Blob> {
  const [head, data] = dataUrl.split(',');
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
}

/**
 * Adds a ready-made set to the library: no Claude request is made. Units with the
 * same name in the subject are reused. Getting the same set again adds nothing; a
 * corrected copy adds what's new and fixes changed answers, unless the player
 * edited or removed that question themselves.
 */
export async function addQuestionSet(db: DB, set: QuestionSet, now = new Date()): Promise<SetResult> {
  const ts = nowIso(now);
  const subject = ((await db.getAll('subjects')) as Subject[]).find((s) => !s.archived && same(s.name, set.subject)) ?? (await repo.putSubject(db, set.subject, now));
  const checksum = `set:${await sha256Hex(`${subject.id}|${JSON.stringify(set)}`)}`;
  let source = await findSourceByChecksum(db, checksum);
  if (!source) {
    const units = ((await db.getAll('units')) as Unit[]).filter((u) => u.subjectId === subject.id && !u.archived);
    const pages: NewPage[] = [];
    const sections: NonNullable<Source['sections']> = [];
    for (const u of set.units) {
      const unit = units.find((x) => same(x.name, u.name)) ?? (await repo.putUnit(db, subject.id, u.name, u.examDate, now));
      const from = pages.length + 1;
      // Without pages of its own, the unit's page is its list of questions, so every question still has a page to point to.
      if (!u.pages.length) pages.push({ text: `${u.name}\n${u.questions.map((q, i) => `${q.number ?? i + 1}. ${q.prompt}`).join('\n')}`, textOrigin: 'pasted' });
      for (const p of u.pages) pages.push({ text: p.text, textOrigin: 'pasted', image: p.image ? await imageBlob(p.image) : null });
      sections.push({ unitId: unit.id, from, to: pages.length });
    }
    source = await createSource(db, { unitId: sections[0].unitId, title: set.title, kind: 'text', checksum, originals: [], pages }, now);
    source = { ...source, sections, readyMade: true };
    await db.put('sources', source);
  }

  const pages = await pagesOf(db, source.id);
  const ids: string[] = [];
  let added = 0, updated = 0;
  for (const [ui, u] of set.units.entries()) {
    const { unitId, from } = source.sections![ui];
    for (const q of u.questions) {
      const id = `set-${fnv1a(`${subject.id}|${set.title}|${u.name}`.toLowerCase())}-${fnv1a(`${q.mode}|${q.prompt}`)}`;
      const page = pages[from - 1 + (q.page ?? 1) - 1];
      const content = {
        answer: q.answer, choices: q.choices, accepted: q.accepted, rationale: q.why, answerBasis: q.from,
        sourceRefs: [{ sourceId: source.id, pageId: page.id }], pagePicture: q.picture ? page.id : undefined,
      };
      const old = (await db.get('questions', id)) as Question | undefined;
      if (old) {
        const changed = normalizeAnswer(old.answer) !== normalizeAnswer(q.answer) || JSON.stringify(old.choices ?? []) !== JSON.stringify(q.choices ?? []);
        // Only a question that's still as the last copy of the set left it.
        if (changed && old.status === 'approved' && old.revision === Number(old.origin.jobId ?? 1)) {
          await repo.reviseQuestion(db, old, { ...content, origin: { ...old.origin, jobId: String(old.revision + 1) } }, now);
          updated++;
        }
        continue;
      }
      await db.put('questions', {
        id, unitId, conceptIds: [], mode: q.mode, prompt: q.prompt, ...content, difficulty: q.difficulty ?? 2,
        ...(q.review || q.number ? { review: { title: q.review ?? set.title, number: q.number ?? '' } } : {}),
        ...(q.math ? { answerRule: { kind: 'math' } } : {}),
        status: 'approved', revision: 1, origin: { kind: 'import', provider: PROVIDER, jobId: '1' }, createdAt: ts, updatedAt: ts,
      } satisfies Question);
      ids.push(id);
      added++;
    }
  }
  const { packs: pictures } = await addPicturesFor(db, source.id);
  const firstUnit = unitOfPage(source, 1);
  const inFirst = ((await Promise.all(ids.map((id) => db.get('questions', id)))) as Question[]).filter((q) => q.unitId === firstUnit).map((q) => q.id);
  return { sourceId: source.id, added, updated, units: set.units.map((u) => u.name), pictures, startWith: withPictures(inFirst, (await pictureCards(db, pictures))) };
}
