import type { DB } from './db';
import { nowIso, uid } from './db';
import type { Attempt, AttemptResult, Concept, Question, ReviewState, StudySession, Subject, Unit } from '../../domain/study/types';
import { applyAttempt } from '../../domain/study/scheduler';
import { advance, isFinished } from '../../domain/study/session';
import { localDay } from '../../domain/study/exams';
import { grantsForAttempt, grantsForCorrection, isFlashcardReview, sessionBonus, sessionStats, balanceOf, directPrice, exchangeValue, priceKey, rewardsConfig, tierAmount, trainingSessionGrants, type Grant, type LedgerEntry } from '../../domain/economy/rewards';
import { drawPack, packCost, packDefinitions, eligibleCards, giftPackCards, giftPackReady, isCollectible, isGiftOnly, type InventoryMode } from '../../domain/economy/packs';
import { isEarnedOnly, metAchievements } from '../../domain/economy/achievements';
import type { Catalog } from '../../domain/catalog/types';
import { DEFAULT_SETTINGS, type Settings } from '../../domain/settings';
import demo from '../../content/demo/sample-study.v1.json';
import type { Source, SourcePage } from '../../domain/sources/types';

export class UserFacingError extends Error {}

export interface PackInstance {
  id: string;
  requestId: string;
  packDefId: string;
  packDefVersion: number;
  label: string;
  mode: InventoryMode;
  cost: number;
  cardIds: string[];
  revealed: boolean[];
  /** Ownership granted per index: survives interrupted reveals, never double-grants. */
  granted: boolean[];
  wasNew: (boolean | null)[];
  status: 'unopened' | 'opening' | 'opened';
  acquiredAt: string;
  openedAt?: string;
}

export interface Ownership { id: string; mode: InventoryMode; cardId: string; quantity: number; firstAcquired: string; favorite: boolean }
export interface Acquisition { id: string; cardId: string; mode: InventoryMode; via: 'pack' | 'purchase' | 'exchange_out' | 'achievement'; ref: string; delta: number; ts: string }

const ownKey = (mode: InventoryMode, cardId: string) => `${mode}:${cardId}`;

// ---------- settings ----------
export async function getSettings(db: DB): Promise<Settings> {
  const s = (await db.get('settings', 'settings')) as Settings | undefined;
  // One-time switch to real prizes for players whose settings predate released cards.
  // A player who turns demo mode back on afterwards keeps it (the marker is saved with it).
  const migrated = s && !s.realPrizesSince ? { ...s, demoMode: false, realPrizesSince: DEFAULT_SETTINGS.realPrizesSince } : s;
  return { ...DEFAULT_SETTINGS, ...(migrated ?? {}) };
}
export async function saveSettings(db: DB, patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings(db)), ...patch, id: 'settings' as const };
  await db.put('settings', next);
  return next;
}

// ---------- demo seed ----------
/** Idempotent: seeds the clearly labelled demo material once. Never touches learner data. */
export async function seedDemo(db: DB, now = new Date()): Promise<boolean> {
  if (await db.get('meta', 'demoSeeded')) return false;
  const ts = nowIso(now);
  const tx = db.transaction(['meta', 'subjects', 'units', 'concepts', 'questions', 'sources', 'pages'], 'readwrite');
  for (const s of demo.subjects) await tx.objectStore('subjects').put({ ...s, demo: true, createdAt: ts, updatedAt: ts } satisfies Subject);
  for (const u of demo.units) await tx.objectStore('units').put({ ...u, demo: true, createdAt: ts, updatedAt: ts } satisfies Unit);
  for (const c of demo.concepts) await tx.objectStore('concepts').put({ ...c, createdAt: ts } satisfies Concept);
  for (const src of demo.sources) {
    const source: Source = { id: src.id, unitId: src.unitId, title: src.title, kind: 'text', checksum: `demo:${src.id}`, originalBlobIds: [], fileNames: [], demo: true, createdAt: ts, updatedAt: ts };
    await tx.objectStore('sources').put(source);
    for (const p of src.pages) {
      const page: SourcePage = { id: p.id, sourceId: src.id, index: p.index, rotation: 0, text: p.text, textOrigin: 'demo', status: 'ok', confidence: 1, revision: 1 };
      await tx.objectStore('pages').put(page);
    }
  }
  for (const q of demo.questions) {
    const question: Question = { ...(q as unknown as Question), status: 'approved', revision: 1, origin: { kind: 'demo' }, createdAt: ts, updatedAt: ts };
    await tx.objectStore('questions').put(question);
  }
  await tx.objectStore('meta').put({ key: 'demoSeeded', at: ts });
  await tx.done;
  return true;
}

/**
 * Removes the built-in sample study material (subjects, units, sources, pages,
 * concepts, questions and their review schedule) from a game. Runs on every load,
 * so it also cleans saves that sync in from other devices. Anything the player
 * made stays: a sample subject that holds one of their own units is kept, renamed
 * without "Demo:". Points already earned are never touched. Returns how many
 * records were removed.
 */
export async function removeDemoStudy(db: DB): Promise<number> {
  const stores = ['subjects', 'units', 'questions', 'concepts', 'sources', 'pages', 'reviewStates', 'meta'] as const;
  const tx = db.transaction([...stores], 'readwrite');
  const st = (n: (typeof stores)[number]) => tx.objectStore(n);
  const isDemo = (x: { id?: string; demo?: boolean }) => !!x.demo || (x.id ?? '').startsWith('demo-');
  let removed = 0;
  const del = async (n: (typeof stores)[number], key: string) => { await st(n).delete(key); removed++; };

  const units = (await st('units').getAll()) as Unit[];
  const demoUnits = new Set(units.filter(isDemo).map((u) => u.id));
  for (const id of demoUnits) await del('units', id);
  for (const q of (await st('questions').getAll()) as Question[]) {
    if (q.origin.kind === 'demo' || q.id.startsWith('demo-') || demoUnits.has(q.unitId)) {
      await del('questions', q.id);
      if (await st('reviewStates').get(q.id)) await del('reviewStates', q.id);
    }
  }
  for (const c of (await st('concepts').getAll()) as Concept[]) if (c.id.startsWith('demo-') || demoUnits.has(c.unitId)) await del('concepts', c.id);
  for (const src of (await st('sources').getAll()) as Source[]) {
    if (!isDemo(src) && !demoUnits.has(src.unitId)) continue;
    for (const p of (await st('pages').index('sourceId').getAll(src.id)) as SourcePage[]) await del('pages', p.id);
    await del('sources', src.id);
  }
  const ownUnitSubjects = new Set(units.filter((u) => !demoUnits.has(u.id)).map((u) => u.subjectId));
  for (const s of (await st('subjects').getAll()) as Subject[]) {
    if (!isDemo(s)) continue;
    if (ownUnitSubjects.has(s.id)) {
      if (s.demo || /^Demo:\s*/.test(s.name)) await st('subjects').put({ ...s, demo: undefined, name: s.name.replace(/^Demo:\s*/, ''), updatedAt: nowIso() });
    } else await del('subjects', s.id);
  }
  if (removed) await st('meta').put({ key: 'demoSeeded', at: nowIso(), removed: true });
  await tx.done;
  return removed;
}

// ---------- ledger ----------
export async function ledgerEntries(db: DB): Promise<LedgerEntry[]> {
  const all = (await db.getAll('ledger')) as LedgerEntry[];
  return all.sort((a, b) => a.ts.localeCompare(b.ts));
}
export async function balance(db: DB) { return balanceOf(await ledgerEntries(db)); }

type AnyTx = { objectStore(name: string): any };

function abortTx(tx: { abort(): void; done: Promise<void> }) {
  tx.done.catch(() => {});
  try { tx.abort(); } catch { /* already finished */ }
}

/** Append grants whose key is new. Must run inside a transaction including 'ledger'. */
async function appendGrants(tx: AnyTx, grants: Grant[], now: Date): Promise<LedgerEntry[]> {
  const out: LedgerEntry[] = [];
  const store = tx.objectStore('ledger');
  for (const g of grants) {
    if (await store.index('key').get(g.key)) continue;
    const e: LedgerEntry = { ...g, id: uid('L-'), ts: nowIso(now) };
    await store.add(e);
    out.push(e);
  }
  return out;
}

async function txBalance(tx: AnyTx): Promise<number> {
  return balanceOf((await tx.objectStore('ledger').getAll()) as LedgerEntry[]).balance;
}

// ---------- study ----------
/** `repeat`: questions to show a second time after the main pass (flashcards: cards missed last time). */
export async function createSession(db: DB, s: Omit<StudySession, 'id' | 'cursor' | 'requeue' | 'status' | 'startedAt' | 'rewardsRulesVersion'> & { repeat?: string[] }, now = new Date()): Promise<StudySession> {
  const { repeat, ...rest } = s;
  const session: StudySession = { ...rest, id: uid('S-'), cursor: 0, requeue: (repeat ?? []).filter((id) => rest.questionIds.includes(id)), status: 'active', startedAt: nowIso(now), rewardsRulesVersion: rewardsConfig.rulesVersion };
  await db.put('sessions', session);
  return session;
}

export interface AttemptInput {
  sessionId: string;
  questionId: string;
  response: string;
  result: AttemptResult;
  gradingOrigin: Attempt['gradingOrigin'];
  assisted: boolean;
  /** Re-queue later in this session (practice only, no extra reward). */
  requeue?: boolean;
}

export interface AttemptOutcome { attempt: Attempt; granted: LedgerEntry[]; state: ReviewState; session: StudySession }

/**
 * Records an attempt, updates review state, appends eligible rewards and
 * advances the session — atomically, in one transaction.
 */
export async function recordAttempt(db: DB, input: AttemptInput, now = new Date()): Promise<AttemptOutcome> {
  const tx = db.transaction(['sessions', 'questions', 'attempts', 'reviewStates', 'ledger', 'meta'], 'readwrite');
  const session = (await tx.objectStore('sessions').get(input.sessionId)) as StudySession | undefined;
  const q = (await tx.objectStore('questions').get(input.questionId)) as Question | undefined;
  if (!session || !q) { abortTx(tx); throw new UserFacingError('That session or question no longer exists.'); }
  const prev = (await tx.objectStore('reviewStates').get(q.id)) as ReviewState | undefined;
  const graded = input.gradingOrigin === 'deterministic' || input.gradingOrigin === 'learner_override';
  const applied = applyAttempt(prev, { questionId: q.id, conceptIds: q.conceptIds, result: input.result, assisted: input.assisted, graded }, now);
  const attempt: Attempt = {
    id: uid('A-'), sessionId: session.id, questionId: q.id, questionRevision: q.revision, promptSnapshot: q.prompt,
    response: input.response.slice(0, 4000), result: input.result, gradingOrigin: input.gradingOrigin, assisted: input.assisted,
    cycle: applied.cycle, firstInCycle: applied.firstInCycle, ts: nowIso(now),
  };
  await tx.objectStore('attempts').add(attempt);
  await tx.objectStore('reviewStates').put(applied.state);
  // Flashcard taper: count today's first-in-cycle flashcard reviews (local day).
  let nth: number | undefined;
  if (isFlashcardReview(attempt, session.activity)) {
    const day = localDay(now);
    const prevCount = (await tx.objectStore('meta').get('flashcardDay')) as { key: string; day: string; count: number } | undefined;
    const count = prevCount?.day === day ? prevCount.count : 0;
    nth = attempt.firstInCycle ? count + 1 : count;
    if (attempt.firstInCycle) await tx.objectStore('meta').put({ key: 'flashcardDay', day, count: nth });
  }
  const granted = await appendGrants(tx, grantsForAttempt(attempt, session.activity, applied.recovered, rewardsConfig, nth), now);
  const nextSession = advance(session, !!input.requeue);
  await tx.objectStore('sessions').put(nextSession);
  await tx.done;
  return { attempt, granted, state: applied.state, session: nextSession };
}

/** Ends a session (voluntarily or because the set is finished). Bonus granted at most once. */
export async function endSession(db: DB, sessionId: string, now = new Date()): Promise<{ session: StudySession; bonus: LedgerEntry | null }> {
  const tx = db.transaction(['sessions', 'attempts', 'ledger'], 'readwrite');
  const s = (await tx.objectStore('sessions').get(sessionId)) as StudySession | undefined;
  if (!s) { abortTx(tx); throw new UserFacingError('Session not found.'); }
  const attempts = (await tx.objectStore('attempts').index('sessionId').getAll(sessionId)) as Attempt[];
  const finished = isFinished(s);
  const st = sessionStats(attempts, { finishedSelection: finished, endedVoluntarily: true, openEnded: s.length === null });
  const g = sessionBonus(s.id, st, rewardsConfig, s.activity === 'flashcards' ? localDay(now) : undefined);
  const granted = g ? await appendGrants(tx, [g], now) : [];
  // Training Ground practice: completion bonus (big first, smaller after) and the first-perfect bonus.
  if (s.trainingPackId && s.status === 'active') {
    const ledger = (await tx.objectStore('ledger').getAll()) as LedgerEntry[];
    const completions = ledger.filter((e) => e.key.startsWith(`tg-done:${s.trainingPackId}:`)).length;
    const perfect = ledger.some((e) => e.key === `tg-perfect:${s.trainingPackId}`);
    const answered = attempts.filter((a) => a.result !== 'skipped');
    const allRight = answered.length > 0 && answered.every((a) => a.result === 'correct' && !a.assisted) && new Set(answered.map((a) => a.questionId)).size === s.questionIds.length;
    await appendGrants(tx, trainingSessionGrants(s.trainingPackId, s.id, { distinctValid: st.distinctValid, finished, allRight, questions: s.questionIds.length }, { completions, perfect }), now);
  }
  const next: StudySession = s.status === 'active' ? { ...s, status: finished ? 'completed' : 'ended', endedAt: nowIso(now) } : s;
  await tx.objectStore('sessions').put(next);
  await tx.done;
  return { session: next, bonus: granted[0] ?? null };
}

/**
 * The learner says an answer marked wrong was actually right. The attempt
 * history keeps the original result; eligible points are granted once.
 */
export async function overrideGrade(db: DB, attemptId: string, now = new Date()): Promise<LedgerEntry[]> {
  const tx = db.transaction(['attempts', 'reviewStates', 'ledger'], 'readwrite');
  const a = (await tx.objectStore('attempts').get(attemptId)) as Attempt | undefined;
  if (!a || (a.result !== 'incorrect' && a.result !== 'dont_know')) { await tx.done; return []; }
  const updated: Attempt = { ...a, overriddenFrom: a.result, result: 'correct', gradingOrigin: 'learner_override' };
  await tx.objectStore('attempts').put(updated);
  const st = (await tx.objectStore('reviewStates').get(a.questionId)) as ReviewState | undefined;
  if (st) {
    const e = { ...st.evidence, gradedIncorrect: Math.max(0, st.evidence.gradedIncorrect - 1), gradedCorrect: st.evidence.gradedCorrect + 1 };
    let fixed: ReviewState = { ...st, evidence: e };
    // Recalculate fairly: if this was the cycle-opening attempt, the cycle now counts as a success.
    if (a.firstInCycle && st.cycle === a.cycle && st.cycleOutcome === 'miss') {
      const step = 0;
      fixed = { ...fixed, cycleOutcome: 'success', step, due: new Date(now.getTime() + 86400_000).toISOString(), evidence: { ...e, successCycles: e.successCycles + 1 } };
    }
    await tx.objectStore('reviewStates').put(fixed);
  }
  const granted = await appendGrants(tx, grantsForCorrection(updated, !!st?.prevCycleMissed && st.cycle === a.cycle), now);
  await tx.done;
  return granted;
}

// ---------- packs ----------
export async function redeemPack(db: DB, catalog: Catalog, packDefId: string, mode: InventoryMode, requestId: string, rand: () => number, now = new Date()): Promise<PackInstance> {
  const def = packDefinitions.find((p) => p.packDefId === packDefId);
  if (!def || def.releaseState !== 'released') throw new UserFacingError('That pack is not available.');
  const cost = packCost(def);
  const cards = eligibleCards(catalog, def.setIds, mode);
  // Draw before opening the transaction (pure), then commit atomically.
  let cardIds: string[];
  try { cardIds = drawPack(def, cards, rand); } catch (e) { throw new UserFacingError((e as Error).message); }
  const tx = db.transaction(['ledger', 'packs'], 'readwrite');
  const existing = (await tx.objectStore('packs').index('requestId').get(requestId)) as PackInstance | undefined;
  if (existing) { await tx.done; return existing; } // double-click / retry: same pack, no second charge
  const bal = await txBalance(tx);
  if (bal < cost) { abortTx(tx); throw new UserFacingError(`Not enough ${rewardsConfig.currency.short}: this pack costs ${cost}, you have ${bal}.`); }
  const pack: PackInstance = {
    id: uid('P-'), requestId, packDefId: def.packDefId, packDefVersion: def.version, label: def.label, mode, cost: cost, cardIds,
    revealed: cardIds.map(() => false), granted: cardIds.map(() => false), wasNew: cardIds.map(() => null), status: 'unopened', acquiredAt: nowIso(now),
  };
  await tx.objectStore('packs').add(pack);
  await appendGrants(tx, [{ key: `spend:pack:${requestId}`, delta: -cost, reason: 'pack_redeem', label: `Redeemed ${def.label}`, rulesVersion: rewardsConfig.rulesVersion, ref: pack.id }], now);
  await tx.done;
  return pack;
}

/** Reveal one card (or all). Ownership is granted exactly once per card slot. */
export async function revealCards(db: DB, packId: string, indexes: number[] | 'all', now = new Date()): Promise<PackInstance> {
  const tx = db.transaction(['packs', 'ownership', 'acquisitions'], 'readwrite');
  const p = (await tx.objectStore('packs').get(packId)) as PackInstance | undefined;
  if (!p) { abortTx(tx); throw new UserFacingError('Pack not found.'); }
  const idxs = indexes === 'all' ? p.cardIds.map((_, i) => i) : indexes;
  const next: PackInstance = { ...p, revealed: [...p.revealed], granted: [...p.granted], wasNew: [...p.wasNew], status: 'opening' };
  for (const i of idxs) {
    if (i < 0 || i >= p.cardIds.length) continue;
    next.revealed[i] = true;
    if (next.granted[i]) continue;
    const cardId = p.cardIds[i];
    const key = ownKey(p.mode, cardId);
    const own = (await tx.objectStore('ownership').get(key)) as Ownership | undefined;
    next.wasNew[i] = !own || own.quantity === 0;
    await tx.objectStore('ownership').put(own ? { ...own, quantity: own.quantity + 1 } : { id: key, mode: p.mode, cardId, quantity: 1, firstAcquired: nowIso(now), favorite: false });
    await tx.objectStore('acquisitions').add({ id: uid('Q-'), cardId, mode: p.mode, via: 'pack', ref: `${p.id}#${i}`, delta: 1, ts: nowIso(now) } satisfies Acquisition);
    next.granted[i] = true;
  }
  if (next.revealed.every(Boolean)) { next.status = 'opened'; next.openedAt = p.openedAt ?? nowIso(now); }
  await tx.objectStore('packs').put(next);
  await tx.done;
  return next;
}

export async function buyCard(db: DB, catalog: Catalog, cardId: string, mode: InventoryMode, requestId: string, now = new Date()): Promise<{ price: number }> {
  const card = catalog.cards.get(cardId);
  if (!card || !isCollectible(card, mode)) throw new UserFacingError('That card is not available yet.');
  const price = directPrice(priceKey(card));
  const tx = db.transaction(['ledger', 'ownership', 'acquisitions'], 'readwrite');
  const key = `spend:card:${requestId}`;
  if (await tx.objectStore('ledger').index('key').get(key)) { await tx.done; return { price }; }
  const bal = await txBalance(tx);
  if (bal < price) { abortTx(tx); throw new UserFacingError(`Not enough ${rewardsConfig.currency.short}: ${card.name} costs ${price}, you have ${bal}.`); }
  await appendGrants(tx, [{ key, delta: -price, reason: 'card_purchase', label: `Bought ${card.name} (${card.cardId})`, rulesVersion: rewardsConfig.rulesVersion, ref: cardId }], now);
  const ok = ownKey(mode, cardId);
  const own = (await tx.objectStore('ownership').get(ok)) as Ownership | undefined;
  await tx.objectStore('ownership').put(own ? { ...own, quantity: own.quantity + 1 } : { id: ok, mode, cardId, quantity: 1, firstAcquired: nowIso(now), favorite: false });
  await tx.objectStore('acquisitions').add({ id: uid('Q-'), cardId, mode, via: 'purchase', ref: requestId, delta: 1, ts: nowIso(now) } satisfies Acquisition);
  await tx.done;
  return { price };
}

/** Exchange spare copies. The last copy is never consumed. */
export async function exchangeDuplicates(db: DB, catalog: Catalog, cardId: string, mode: InventoryMode, qty: number, requestId: string, now = new Date()): Promise<{ credited: number }> {
  const card = catalog.cards.get(cardId);
  if (!card) throw new UserFacingError('Unknown card.');
  if (!Number.isInteger(qty) || qty < 1) throw new UserFacingError('Choose how many spare copies to exchange.');
  const tx = db.transaction(['ledger', 'ownership', 'acquisitions'], 'readwrite');
  const key = `exchange:${requestId}`;
  if (await tx.objectStore('ledger').index('key').get(key)) { await tx.done; return { credited: 0 }; }
  const ok = ownKey(mode, cardId);
  const own = (await tx.objectStore('ownership').get(ok)) as Ownership | undefined;
  const spare = (own?.quantity ?? 0) - 1;
  if (qty > spare) { abortTx(tx); throw new UserFacingError(spare > 0 ? `You only have ${spare} spare cop${spare === 1 ? 'y' : 'ies'}.` : 'Your last copy is kept. There are no spares to exchange.'); }
  const credited = exchangeValue(priceKey(card)) * qty;
  await tx.objectStore('ownership').put({ ...own!, quantity: own!.quantity - qty });
  await tx.objectStore('acquisitions').add({ id: uid('Q-'), cardId, mode, via: 'exchange_out', ref: requestId, delta: -qty, ts: nowIso(now) } satisfies Acquisition);
  await appendGrants(tx, [{ key, delta: credited, reason: 'duplicate_exchange', label: `Exchanged ${qty}× ${card.name}`, rulesVersion: rewardsConfig.rulesVersion, ref: cardId }], now);
  await tx.done;
  return { credited };
}

export async function toggleFavorite(db: DB, mode: InventoryMode, cardId: string): Promise<void> {
  const k = ownKey(mode, cardId);
  const own = (await db.get('ownership', k)) as Ownership | undefined;
  if (own) await db.put('ownership', { ...own, favorite: !own.favorite });
}

// ---------- library CRUD ----------
export async function putSubject(db: DB, name: string, now = new Date()): Promise<Subject> {
  const s: Subject = { id: uid('subj-'), name: name.trim(), createdAt: nowIso(now), updatedAt: nowIso(now) };
  await db.put('subjects', s);
  return s;
}
export async function putUnit(db: DB, subjectId: string, name: string, examDate?: string, now = new Date()): Promise<Unit> {
  const u: Unit = { id: uid('unit-'), subjectId, name: name.trim(), examDate: examDate || undefined, createdAt: nowIso(now), updatedAt: nowIso(now) };
  await db.put('units', u);
  return u;
}

/**
 * Saves an edit as a new revision; the old revision is archived (attempt history
 * keeps pointing at it). Approved content is never silently overwritten.
 */
export async function reviseQuestion(db: DB, prev: Question, patch: Partial<Question>, now = new Date()): Promise<Question> {
  // Unapproved drafts are edited in place; anything approved gets a new revision.
  if (prev.status === 'draft' || (prev.status === 'flagged' && prev.id.startsWith('draft-'))) {
    const q = { ...prev, ...patch, id: prev.id, updatedAt: nowIso(now) };
    await db.put('questions', q);
    return q;
  }
  const tx = db.transaction(['questions', 'reviewStates'], 'readwrite');
  const q: Question = { ...prev, ...patch, id: prev.id, revision: prev.revision + 1, updatedAt: nowIso(now) };
  await tx.objectStore('questions').put({ ...prev, id: `${prev.id}@r${prev.revision}`, status: 'archived', updatedAt: nowIso(now) });
  await tx.objectStore('questions').put({ ...q, supersedes: `${prev.id}@r${prev.revision}` });
  await tx.done;
  return q;
}

export async function deleteUnitCascade(db: DB, unitId: string): Promise<{ questions: number; sources: number }> {
  const tx = db.transaction(['units', 'questions', 'concepts', 'sources', 'pages', 'blobs', 'reviewStates'], 'readwrite');
  const qs = (await tx.objectStore('questions').index('unitId').getAll(unitId)) as Question[];
  for (const q of qs) { await tx.objectStore('questions').delete(q.id); await tx.objectStore('reviewStates').delete(q.id); }
  const cs = (await tx.objectStore('concepts').index('unitId').getAll(unitId)) as Concept[];
  for (const c of cs) await tx.objectStore('concepts').delete(c.id);
  const srcs = (await tx.objectStore('sources').index('unitId').getAll(unitId)) as Source[];
  for (const s of srcs) {
    const pages = (await tx.objectStore('pages').index('sourceId').getAll(s.id)) as SourcePage[];
    for (const p of pages) { await tx.objectStore('pages').delete(p.id); if (p.imageBlobId) await tx.objectStore('blobs').delete(p.imageBlobId); }
    for (const b of s.originalBlobIds) await tx.objectStore('blobs').delete(b);
    await tx.objectStore('sources').delete(s.id);
  }
  await tx.objectStore('units').delete(unitId);
  await tx.done;
  // Attempts and reward ledger are deliberately kept: earned points never disappear.
  return { questions: qs.length, sources: srcs.length };
}

// ---------- gifts from the admin ----------
export interface AdminGift { id: string; kind: 'rp' | 'pack' | 'card'; amount: number; packDefId?: string | null; cardId?: string | null; note?: string | null }

/**
 * Applies one admin gift exactly once (keyed by the gift id): RP becomes a ledger
 * credit; packs become free unopened packs in the player's current inventory mode;
 * a card becomes a one-card gift pack (so it's revealed like any pack), one per copy.
 * Returns false if it was already applied.
 */
export async function applyAdminGift(db: DB, catalog: Catalog, gift: AdminGift, mode: InventoryMode, rand: () => number, now = new Date()): Promise<boolean> {
  const note = gift.note ? `: ${gift.note}` : '';
  if (gift.kind === 'rp') {
    const tx = db.transaction(['ledger'], 'readwrite');
    const added = await appendGrants(tx, [{ key: `gift:${gift.id}`, delta: gift.amount, reason: 'admin_gift', label: `A gift${note}`, rulesVersion: rewardsConfig.rulesVersion }], now);
    await tx.done;
    return added.length > 0;
  }
  let label: string, packDefId: string, packDefVersion: number;
  const draws: string[][] = [];
  if (gift.kind === 'card') {
    const card = gift.cardId ? catalog.cards.get(gift.cardId) : undefined;
    // Not yet collectible here (e.g. a planned card outside demo mode): stays pending.
    if (!card || !(isCollectible(card, mode) || isEarnedOnly(card) || isGiftOnly(card))) throw new UserFacingError('That gifted card is not available yet.');
    for (let i = 0; i < gift.amount; i++) draws.push([card.cardId]);
    label = 'Gift card'; packDefId = 'gift-card'; packDefVersion = 1;
  } else {
    const def = packDefinitions.find((p) => p.packDefId === gift.packDefId);
    if (!def) throw new UserFacingError('A gifted pack is no longer available.');
    if (def.giftOnly && !giftPackReady(catalog, def)) throw new UserFacingError('That gift pack is not ready yet.');
    const cards = def.giftOnly ? giftPackCards(catalog, def) : eligibleCards(catalog, def.setIds, mode);
    for (let i = 0; i < gift.amount; i++) {
      try { draws.push(drawPack(def, cards, rand)); } catch (e) { throw new UserFacingError((e as Error).message); }
    }
    label = def.giftOnly ? def.label : `${def.label} (gift)`; packDefId = def.packDefId; packDefVersion = def.version;
  }
  const tx = db.transaction(['packs'], 'readwrite');
  const store = tx.objectStore('packs');
  let added = false;
  for (let i = 0; i < gift.amount; i++) {
    const requestId = `gift:${gift.id}:${i}`;
    if (await store.index('requestId').get(requestId)) continue;
    const cardIds = draws[i];
    await store.add({
      id: uid('P-'), requestId, packDefId, packDefVersion, label, mode, cost: 0, cardIds,
      revealed: cardIds.map(() => false), granted: cardIds.map(() => false), wasNew: cardIds.map(() => null), status: 'unopened', acquiredAt: nowIso(now),
    } satisfies PackInstance);
    added = true;
  }
  await tx.done;
  return added;
}

// ---------- achievements ----------
export interface AchievementRecord { key: string; achievementId: string; cardId: string; title: string; text: string; at: string; seen: boolean }

/**
 * Gives every achievement card whose rule is now met and that this player hasn't
 * earned yet (one copy, in the current inventory mode). Safe to call often.
 * Returns the newly earned ones.
 */
/** Answers given in Training Ground practice sessions. */
export async function trainingAttempts(db: DB, sessions: StudySession[]): Promise<Attempt[]> {
  const ids = sessions.filter((s) => s.trainingPackId).map((s) => s.id);
  const idx = db.transaction('attempts').objectStore('attempts').index('sessionId');
  return (await Promise.all(ids.map((id) => idx.getAll(id) as Promise<Attempt[]>))).flat();
}

export async function grantAchievements(db: DB, catalog: Catalog, mode: InventoryMode, now = new Date()): Promise<AchievementRecord[]> {
  const sessions = (await db.getAll('sessions')) as StudySession[];
  const attempts = (await trainingAttempts(db, sessions));
  const met = metAchievements(catalog, { sessions, attempts });
  if (!met.length) return [];
  const tx = db.transaction(['meta', 'ownership', 'acquisitions'], 'readwrite');
  const out: AchievementRecord[] = [];
  for (const { card, info } of met) {
    const key = `achievement:${info.id}`;
    if (await tx.objectStore('meta').get(key)) continue;
    const rec: AchievementRecord = { key, achievementId: info.id, cardId: card.cardId, title: info.title, text: info.text, at: nowIso(now), seen: false };
    await tx.objectStore('meta').put(rec);
    const ok = ownKey(mode, card.cardId);
    const own = (await tx.objectStore('ownership').get(ok)) as Ownership | undefined;
    await tx.objectStore('ownership').put(own ? { ...own, quantity: own.quantity + 1 } : { id: ok, mode, cardId: card.cardId, quantity: 1, firstAcquired: nowIso(now), favorite: false });
    await tx.objectStore('acquisitions').add({ id: uid('Q-'), cardId: card.cardId, mode, via: 'achievement', ref: info.id, delta: 1, ts: nowIso(now) } satisfies Acquisition);
    out.push(rec);
  }
  await tx.done;
  return out;
}

/** Earned achievements the player hasn't seen the reveal for yet, oldest first. */
export async function unseenAchievements(db: DB): Promise<AchievementRecord[]> {
  const all = (await db.getAll('meta')) as Partial<AchievementRecord>[];
  return all.filter((m): m is AchievementRecord => typeof m.key === 'string' && m.key.startsWith('achievement:') && m.seen === false).sort((a, b) => a.at.localeCompare(b.at));
}

export async function markAchievementSeen(db: DB, key: string): Promise<void> {
  const m = (await db.get('meta', key)) as AchievementRecord | undefined;
  if (m && !m.seen) await db.put('meta', { ...m, seen: true });
}

// ---------- Training Ground ----------
/** Adds Training Ground questions to a unit. Questions already there are left as they are (restore: bring back archived ones). */
export async function addTrainingSet(db: DB, set: { concepts: Concept[]; questions: Question[] }, restore = false): Promise<number> {
  const tx = db.transaction(['questions', 'concepts'], 'readwrite');
  for (const c of set.concepts) if (!(await tx.objectStore('concepts').get(c.id))) await tx.objectStore('concepts').put(c);
  let added = 0;
  for (const q of set.questions) {
    const have = (await tx.objectStore('questions').get(q.id)) as Question | undefined;
    if (have && !(restore && have.status === 'archived')) continue;
    await tx.objectStore('questions').put(have ? { ...have, status: 'approved', updatedAt: q.updatedAt } : q);
    added++;
  }
  await tx.done;
  return added;
}

/**
 * The Training Ground's own unit for a pack (in a subject named like the pack's
 * subject), made the first time the pack is practiced. Practice questions live
 * here, so they earn RP and come back for review like any other question.
 */
export async function ensureTrainingUnit(db: DB, pack: { id: string; title: string; subject: string }, now = new Date()): Promise<Unit> {
  const id = `unit-tg-${pack.id}`;
  const have = (await db.get('units', id)) as Unit | undefined;
  if (have) {
    if (have.archived) { const u = { ...have, archived: false, updatedAt: nowIso(now) }; await db.put('units', u); return u; }
    return have;
  }
  const subjects = ((await db.getAll('subjects')) as Subject[]).filter((s) => !s.archived && !s.demo);
  const subj = subjects.find((s) => s.name.trim().toLowerCase() === pack.subject.toLowerCase()) ?? await putSubject(db, pack.subject, now);
  const u: Unit = { id, subjectId: subj.id, name: `${pack.title} (Training Ground)`, createdAt: nowIso(now), updatedAt: nowIso(now) };
  await db.put('units', u);
  return u;
}

/**
 * RP for finishing a Training Ground order puzzle: a big amount the first time,
 * smaller after (rewards trainingGround.puzzle), and a one-time bonus the first
 * time every piece is right. Small repeat payments stop after a few a day.
 */
export async function grantTrainingPuzzle(db: DB, packId: string, allRight: boolean, now = new Date()): Promise<LedgerEntry[]> {
  const tg = rewardsConfig.trainingGround;
  const tx = db.transaction(['ledger'], 'readwrite');
  const store = tx.objectStore('ledger');
  const mine = ((await store.getAll()) as LedgerEntry[]).filter((e) => e.reason === 'training_puzzle' && e.ref === packId && e.key.startsWith('tg-order:'));
  const n = mine.length;
  const today = localDay(now);
  const paidToday = mine.filter((e) => localDay(new Date(e.ts)) === today).length;
  const rv = rewardsConfig.rulesVersion;
  const grants: Grant[] = [];
  if (n < tg.puzzle.length - 1 || paidToday < tg.puzzlesPerDay) grants.push({ key: `tg-order:${packId}:${n}`, delta: tierAmount(tg.puzzle, n), reason: 'training_puzzle', label: n === 0 ? 'First order puzzle!' : 'Order puzzle done', rulesVersion: rv, ref: packId });
  if (allRight) grants.push({ key: `tg-order-perfect:${packId}`, delta: tg.puzzlePerfect, reason: 'training_puzzle', label: 'First perfect order puzzle!', rulesVersion: rv, ref: packId });
  const out = await appendGrants(tx, grants, now);
  await tx.done;
  return out;
}
