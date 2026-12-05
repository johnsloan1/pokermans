import { describe, expect, it } from 'vitest';
import { examUnits, interleaveBySubject, isOnExam, localDay, studyLink, upcoming } from '../src/domain/study/exams';
import { selectPool, orderSession } from '../src/domain/study/session';
import type { Question, Subject, Unit } from '../src/domain/study/types';

const ts = '2026-12-01T00:00:00Z';
const subj = (id: string, extra: Partial<Subject> = {}): Subject => ({ id, name: id, createdAt: ts, updatedAt: ts, ...extra });
const unit = (id: string, subjectId: string, extra: Partial<Unit> = {}): Unit => ({ id, subjectId, name: id, createdAt: ts, updatedAt: ts, ...extra });
const q = (id: string, unitId: string): Question => ({ id, unitId, conceptIds: [], mode: 'flashcard', prompt: id, answer: 'a', sourceRefs: [], status: 'approved', revision: 1, origin: { kind: 'manual' }, createdAt: ts, updatedAt: ts });

const chem = subj('chem', { midtermDate: '2026-12-15', finalDate: '2027-01-20' });
const units = [
  unit('atoms', 'chem', { examDate: '2026-12-08' }),
  unit('bonds', 'chem', { examDate: '2026-12-15' }),
  unit('gases', 'chem', { examDate: '2027-01-10' }),
  unit('lab', 'chem'),
  unit('old', 'chem', { archived: true }),
  unit('poems', 'eng', { examDate: '2026-12-10' }),
];

describe('midterms and finals', () => {
  it('midterm covers units tested on or before it, plus undated units; final covers all', () => {
    expect(examUnits(chem, units, 'midterm').map((u) => u.id)).toEqual(['atoms', 'bonds', 'lab']);
    expect(examUnits(chem, units, 'final').map((u) => u.id)).toEqual(['atoms', 'bonds', 'gases', 'lab']);
  });
  it('a per-unit choice overrides the default', () => {
    const gases = { ...units[2], exams: { midterm: true } };
    const lab = { ...units[3], exams: { final: false } };
    expect(isOnExam(chem, gases, 'midterm')).toBe(true);
    expect(isOnExam(chem, lab, 'final')).toBe(false);
    expect(isOnExam(chem, lab, 'midterm')).toBe(true);
  });
  it('without a midterm date, the midterm covers every unit', () => {
    expect(examUnits(subj('chem'), units, 'midterm')).toHaveLength(4);
  });
  it('study pool for an exam only uses that exam\'s units', () => {
    const qs = [q('q1', 'atoms'), q('q2', 'gases'), q('q3', 'poems'), q('q4', 'lab')];
    const pool = selectPool({ kind: 'exam', subjectId: 'chem', exam: 'midterm' }, 'flashcards', { questions: qs, units, subjects: [chem, subj('eng')], states: new Map(), now: new Date() });
    expect(pool.map((x) => x.id).sort()).toEqual(['q1', 'q4']);
  });
});

describe('coming up', () => {
  it('lists tests, midterms and finals from today on, soonest first; past and archived left out', () => {
    const now = new Date('2026-12-09T10:00');
    const list = upcoming([chem, subj('eng')], units, now);
    expect(list.map((i) => `${i.kind}:${i.date}`)).toEqual(['test:2026-12-10', 'test:2026-12-15', 'midterm:2026-12-15', 'test:2027-01-10', 'final:2027-01-20']);
    expect(localDay(now)).toBe('2026-12-09');
  });
  it('links straight to the right study setup', () => {
    expect(studyLink({ kind: 'midterm', date: '2026-12-15', subjectId: 'chem', label: '' })).toBe('study?kind=exam&subject=chem&exam=midterm&activity=review');
    expect(studyLink({ kind: 'test', date: '2026-12-10', subjectId: 'eng', unitId: 'poems', label: '' })).toBe('study?kind=units&unit=poems&activity=review');
  });
});

describe('study everything', () => {
  it('takes turns between subjects', () => {
    const qs = [q('c1', 'atoms'), q('c2', 'atoms'), q('c3', 'bonds'), q('e1', 'poems'), q('e2', 'poems')];
    const order = interleaveBySubject(qs, units).map((x) => x.id);
    expect(order).toEqual(['c1', 'e1', 'c2', 'e2', 'c3']);
  });
  it('an "Everything" session mixes subjects and keeps every question', () => {
    const qs = [q('c1', 'atoms'), q('c2', 'bonds'), q('c3', 'gases'), q('e1', 'poems'), q('e2', 'poems'), q('e3', 'poems')];
    let i = 0;
    const out = orderSession(qs, { kind: 'all' }, 'quiz', units, new Map(), new Date(), () => (i++ % 7) / 7);
    expect(out).toHaveLength(6);
    const subj = (id: string) => id[0];
    for (let k = 1; k < out.length; k++) expect(subj(out[k].id)).not.toBe(subj(out[k - 1].id));
  });
});
