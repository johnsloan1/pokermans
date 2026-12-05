import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openPokerDb } from '../src/adapters/storage/db';
import * as repo from '../src/adapters/storage/repo';
import { flashcardPointDue } from '../src/domain/economy/rewards';
import { flashcardRank, flashcardRepeats, orderPool } from '../src/domain/study/session';
import { newReviewState } from '../src/domain/study/scheduler';
import type { LedgerEntry } from '../src/domain/economy/rewards';
import type { Question, ReviewState } from '../src/domain/study/types';

const ts = '2026-12-01T00:00:00Z';
const card = (id: string, unitId = 'u1'): Question => ({ id, unitId, conceptIds: [], mode: 'flashcard', prompt: `Front ${id}`, answer: `Back ${id}`, sourceRefs: [], status: 'approved', revision: 1, origin: { kind: 'manual' }, createdAt: ts, updatedAt: ts });
const state = (id: string, extra: Partial<ReviewState> & { missed?: number; known?: number } = {}): ReviewState => {
  const s = newReviewState(id, []);
  return { ...s, lastReview: ts, cycleAttempted: true, ...extra, evidence: { ...s.evidence, selfMissed: extra.missed ?? 0, selfKnown: extra.known ?? 0 } };
};

describe('flashcard points taper off during the day', () => {
  it('1 per card for the first 20, then 1 per 2 cards up to 60, then 1 per 5', () => {
    const paid = (from: number, to: number) => { let n = 0; for (let i = from; i <= to; i++) if (flashcardPointDue(i)) n++; return n; };
    expect(paid(1, 20)).toBe(20);
    expect(paid(21, 60)).toBe(20);
    expect(paid(61, 160)).toBe(20);
    expect(paid(161, 165)).toBe(1); // always something
    expect(flashcardPointDue(21)).toBe(false);
    expect(flashcardPointDue(22)).toBe(true);
    expect(flashcardPointDue(65)).toBe(true);
  });

  it('in the game: counts per day, never pays twice for the same card in a cycle, resets the next day', async () => {
    const db = await openPokerDb('fc-taper');
    const ids = Array.from({ length: 30 }, (_, i) => `q${String(i).padStart(2, '0')}`);
    for (const id of ids) await db.put('questions', card(id));
    await db.put('units', { id: 'u1', subjectId: 's1', name: 'U', createdAt: ts, updatedAt: ts });
    const day1 = new Date('2026-12-07T15:00:00');
    const fcPoints = async () => ((await db.getAll('ledger')) as LedgerEntry[]).filter((e) => e.reason === 'flashcard_review').reduce((n, e) => n + e.delta, 0);

    const run = async (when: Date, result: 'self_known' | 'self_missed') => {
      const s = await repo.createSession(db, { activity: 'flashcards', selection: { kind: 'all' }, length: ids.length, feedback: 'immediate', questionIds: ids }, when);
      for (const id of ids) await repo.recordAttempt(db, { sessionId: s.id, questionId: id, response: '', result, gradingOrigin: 'self', assisted: false }, when);
      return repo.endSession(db, s.id, when);
    };
    const first = await run(day1, 'self_known');
    expect(await fcPoints()).toBe(25); // 20 + 5 (cards 21–30, one per 2)
    expect(first.bonus?.delta).toBe(5);

    // Same cards again the same day: nothing new, and no second flashcard bonus that day.
    const again = await run(new Date('2026-12-07T18:00:00'), 'self_known');
    expect(await fcPoints()).toBe(25);
    expect(again.bonus).toBeNull();

    // Cards known yesterday are due again after a day; the daily count starts over.
    await run(new Date('2026-12-08T16:00:00'), 'self_known');
    expect(await fcPoints()).toBe(50);
  });
});

describe('missed flashcards come back more often', () => {
  it('missed cards first, then unsure, then not seen yet, then the rest (most-missed sooner)', () => {
    const states = new Map<string, ReviewState>([
      ['known', state('known', { cycleOutcome: 'success', known: 5 })],
      ['shaky', state('shaky', { cycleOutcome: 'success', known: 2, missed: 2 })],
      ['missed', state('missed', { cycleOutcome: 'miss', missed: 1 })],
      ['unsure', state('unsure', { cycleOutcome: 'unsure' })],
    ]);
    const qs = ['known', 'new', 'shaky', 'missed', 'unsure'].map((id) => card(id));
    let i = 0;
    const order = orderPool(qs, 'flashcards', states, new Date(), () => ((i++ * 7) % 10) / 10).map((q) => q.id);
    expect(order).toEqual(['missed', 'unsure', 'new', 'shaky', 'known']);
    expect(flashcardRank(states.get('shaky'))).toBeLessThan(flashcardRank(states.get('known')));
  });

  it('cards missed last time are shown a second time at the end of the session', async () => {
    const states = new Map<string, ReviewState>([['b', state('b', { cycleOutcome: 'miss' })]]);
    const qs = ['a', 'b', 'c'].map((id) => card(id));
    expect(flashcardRepeats(qs, states)).toEqual(['b']);
    const db = await openPokerDb('fc-repeat');
    const s = await repo.createSession(db, { activity: 'flashcards', selection: { kind: 'all' }, length: 3, feedback: 'immediate', questionIds: ['b', 'a', 'c'], repeat: ['b', 'zz'] });
    expect(s.requeue).toEqual(['b']); // only cards in this session
    expect('repeat' in s).toBe(false);
  });
});
