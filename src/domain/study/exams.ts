import type { Question, Subject, Unit } from './types';

/**
 * Test dates, midterms and finals.
 *
 * - A unit's test date (Unit.examDate) is the test for that unit.
 * - A subject can have a midterm date and a final date.
 * - The final covers every unit of the subject; the midterm covers units whose
 *   test is on or before the midterm (or that have no test date). Either can be
 *   changed per unit (Unit.exams), which always wins.
 * - Exam study only uses units whose own test has passed (or that have no test
 *   date): until then the unit is studied for its own test. "Include units not
 *   tested yet" overrides that for one session.
 * - A unit's test counts as passed the day after its date.
 * Dates are calendar days (YYYY-MM-DD) in the player's own time zone. Nothing here
 * counts down or nags: dates only order what's shown.
 */
export type ExamKind = 'midterm' | 'final';

export function defaultOnExam(subject: Subject, unit: Unit, exam: ExamKind): boolean {
  if (exam === 'final') return true;
  if (!subject.midtermDate || !unit.examDate) return true;
  return unit.examDate <= subject.midtermDate;
}

export function isOnExam(subject: Subject, unit: Unit, exam: ExamKind): boolean {
  return unit.exams?.[exam] ?? defaultOnExam(subject, unit, exam);
}

export function examUnits(subject: Subject, units: Unit[], exam: ExamKind): Unit[] {
  return units.filter((u) => u.subjectId === subject.id && !u.archived && isOnExam(subject, u, exam));
}

/** Has this unit's own test happened? (Undated units count as covered.) */
export function testPassed(unit: Unit, now: Date): boolean {
  return !unit.examDate || unit.examDate < localDay(now);
}

/** Units used when studying for an exam now: on the exam, and tested already (unless includeUpcoming). */
export function examStudyUnits(subject: Subject, units: Unit[], exam: ExamKind, now: Date, includeUpcoming = false): { included: Unit[]; notYet: Unit[] } {
  const all = examUnits(subject, units, exam);
  if (includeUpcoming) return { included: all, notYet: [] };
  return { included: all.filter((u) => testPassed(u, now)), notYet: all.filter((u) => !testPassed(u, now)) };
}

/** Unit tests whose date has passed, most recent first (so a moved test is easy to find). */
export function pastTests(subjects: Subject[], units: Unit[], now: Date): UpcomingItem[] {
  const today = localDay(now);
  const live = new Map(subjects.filter((s) => !s.archived).map((s) => [s.id, s]));
  return units
    .filter((u) => !u.archived && u.examDate && u.examDate < today && live.has(u.subjectId))
    .map((u) => ({ kind: 'test' as const, date: u.examDate!, subjectId: u.subjectId, unitId: u.id, label: testLabel(live.get(u.subjectId)!.name, u.name) }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.label.localeCompare(b.label));
}

export interface UpcomingItem {
  kind: 'test' | ExamKind;
  date: string;
  subjectId: string;
  unitId?: string;
  /** e.g. "Chemistry midterm", "Chemistry · Atoms test" */
  label: string;
}

/** Local calendar day as YYYY-MM-DD. */
export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Tests, midterms and finals from today on, soonest first. */
export function upcoming(subjects: Subject[], units: Unit[], now: Date): UpcomingItem[] {
  const today = localDay(now);
  const live = subjects.filter((s) => !s.archived);
  const byId = new Map(live.map((s) => [s.id, s]));
  const out: UpcomingItem[] = [];
  for (const u of units) {
    const s = byId.get(u.subjectId);
    if (!s || u.archived || !u.examDate || u.examDate < today) continue;
    out.push({ kind: 'test', date: u.examDate, subjectId: s.id, unitId: u.id, label: testLabel(s.name, u.name) });
  }
  for (const s of live) {
    if (s.midtermDate && s.midtermDate >= today) out.push({ kind: 'midterm', date: s.midtermDate, subjectId: s.id, label: `${s.name} midterm` });
    if (s.finalDate && s.finalDate >= today) out.push({ kind: 'final', date: s.finalDate, subjectId: s.id, label: `${s.name} final` });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
}

/** Study-page link for an upcoming item (exam prep defaults to adaptive review). */
export function studyLink(item: UpcomingItem): string {
  return item.kind === 'test'
    ? `study?kind=units&unit=${encodeURIComponent(item.unitId!)}&activity=review`
    : `study?kind=exam&subject=${encodeURIComponent(item.subjectId)}&exam=${item.kind}&activity=review`;
}

/** Friendly date: "Fri, Dec 12" (with the year if it isn't this year). */
export function formatDay(day: string, now = new Date()): string {
  const d = new Date(`${day}T12:00`);
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}

/**
 * "Study everything": spread subjects out so consecutive questions come from
 * different subjects where possible (round-robin over the already-shuffled order).
 */
export function interleaveBySubject(qs: Question[], units: Unit[]): Question[] {
  const subjectOf = new Map(units.map((u) => [u.id, u.subjectId]));
  const groups = new Map<string, Question[]>();
  for (const q of qs) {
    const k = subjectOf.get(q.unitId) ?? '?';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(q);
  }
  const lists = [...groups.values()];
  const out: Question[] = [];
  for (let i = 0; out.length < qs.length; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/** "Chemistry · Atoms test", without doubling when the unit is already called "… test", "… exam" or "… quiz". */
export function testLabel(subjectName: string, unitName: string): string {
  return /\b(test|exam|quiz)$/i.test(unitName.trim()) ? `${subjectName} · ${unitName}` : `${subjectName} · ${unitName} test`;
}

/** Every unit with something coming up: units with an upcoming test, plus the units on an upcoming midterm or final. */
export function comingUpUnits(subjects: Subject[], units: Unit[], now: Date): string[] {
  const ids = new Set<string>();
  const byId = new Map(subjects.map((s) => [s.id, s]));
  for (const it of upcoming(subjects, units, now)) {
    if (it.kind === 'test') ids.add(it.unitId!);
    else { const s = byId.get(it.subjectId); if (s) examUnits(s, units, it.kind).forEach((u) => ids.add(u.id)); }
  }
  return [...ids];
}
