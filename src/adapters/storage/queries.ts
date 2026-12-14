import type { DB } from './db';
import type { Attempt, Concept, Question, ReviewState, StudySession, Subject, Unit } from '../../domain/study/types';
import type { IngestionJob, Source, SourcePage } from '../../domain/sources/types';
import type { Ownership, PackInstance } from './repo';
import type { InventoryMode } from '../../domain/economy/packs';

export interface StudyData {
  subjects: Subject[];
  units: Unit[];
  questions: Question[];
  concepts: Concept[];
  states: Map<string, ReviewState>;
}

export async function loadStudy(db: DB): Promise<StudyData> {
  const [subjects, units, questions, concepts, states] = await Promise.all([
    db.getAll('subjects') as Promise<Subject[]>,
    db.getAll('units') as Promise<Unit[]>,
    db.getAll('questions') as Promise<Question[]>,
    db.getAll('concepts') as Promise<Concept[]>,
    db.getAll('reviewStates') as Promise<ReviewState[]>,
  ]);
  return {
    subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
    units: units.sort((a, b) => a.name.localeCompare(b.name)),
    questions, concepts,
    states: new Map(states.map((s) => [s.questionId, s])),
  };
}

export async function loadOwnership(db: DB, mode: InventoryMode): Promise<Map<string, Ownership>> {
  const all = (await db.getAllFromIndex('ownership', 'mode', mode)) as Ownership[];
  return new Map(all.map((o) => [o.cardId, o]));
}

export async function loadPacks(db: DB): Promise<PackInstance[]> {
  return ((await db.getAll('packs')) as PackInstance[]).sort((a, b) => b.acquiredAt.localeCompare(a.acquiredAt));
}

export async function activeSessions(db: DB): Promise<StudySession[]> {
  return ((await db.getAllFromIndex('sessions', 'status', 'active')) as StudySession[]).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function sessionAttempts(db: DB, sessionId: string): Promise<Attempt[]> {
  return ((await db.getAllFromIndex('attempts', 'sessionId', sessionId)) as Attempt[]).sort((a, b) => a.ts.localeCompare(b.ts));
}

export async function sourcesForUnit(db: DB, unitId: string): Promise<Source[]> {
  // A long file can cover several units; it's listed in each of them.
  return ((await db.getAll('sources')) as Source[]).filter((s) => s.unitId === unitId || s.sections?.some((x) => x.unitId === unitId));
}

export async function jobsForSource(db: DB, sourceId: string): Promise<IngestionJob[]> {
  return ((await db.getAll('jobs')) as IngestionJob[]).filter((j) => j.sourceId === sourceId);
}

export async function getPage(db: DB, pageId: string): Promise<SourcePage | undefined> {
  return (await db.get('pages', pageId)) as SourcePage | undefined;
}

export async function blobUrl(db: DB, blobId: string | undefined): Promise<string | null> {
  if (!blobId) return null;
  const rec = (await db.get('blobs', blobId)) as { blob: Blob } | undefined;
  return rec ? URL.createObjectURL(rec.blob) : null;
}
