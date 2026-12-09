import rewardsJson from '../../content/config/rewards.v1.json';
import type { Activity, Attempt } from '../study/types';
import { shopPrices } from './prices';

export type RewardsConfig = typeof rewardsJson;
export const rewardsConfig: RewardsConfig = rewardsJson;

export interface LedgerEntry {
  id: string;
  /** Unique idempotency key: the same key can never be recorded twice. */
  key: string;
  delta: number;
  reason: 'flashcard_review' | 'quiz_attempt' | 'independent_correct' | 'recovery_bonus' | 'session_complete' | 'pack_redeem' | 'card_purchase' | 'duplicate_exchange' | 'grade_correction' | 'admin_gift' | 'training_puzzle' | 'training_complete';
  label: string;
  rulesVersion: string;
  attemptId?: string;
  sessionId?: string;
  ref?: string;
  ts: string;
}

export type Grant = Omit<LedgerEntry, 'id' | 'ts'>;

/**
 * Points an attempt is eligible for. Keys are per question per review cycle, so
 * reloads, retries, replays and repeated practice can never grant twice.
 * Incorrect answers grant the attempt point and never deduct anything.
 */
/**
 * Flashcard taper: is the nth counted flashcard review of the day (1-based) one that
 * earns a point? Every review in the first tier does; later tiers pay every 2nd, every 5th…
 */
export function flashcardPointDue(nth: number, cfg: RewardsConfig = rewardsConfig): boolean {
  let start = 0;
  for (const t of cfg.flashcardTaper.tiers as { through?: number; every: number }[]) {
    if (t.through === undefined || nth <= t.through) return (nth - start) % t.every === 0;
    start = t.through;
  }
  return false;
}

/** Self-rated reviews (flashcards, or a self-checked answer) count toward the flashcard taper. */
export const isFlashcardReview = (a: Pick<Attempt, 'result' | 'gradingOrigin'>, activity: Activity) =>
  a.result !== 'skipped' && (activity === 'flashcards' || a.result.startsWith('self_') || (a.result === 'dont_know' && a.gradingOrigin === 'self'));

/**
 * `flashcardNth`: for a flashcard review that is the first in its cycle, its number among
 * today's counted flashcard reviews (see flashcardPointDue). Leave it out for no taper.
 */
export function grantsForAttempt(a: Attempt, activity: Activity, recovered: boolean, cfg: RewardsConfig = rewardsConfig, flashcardNth?: number): Grant[] {
  const g: Grant[] = [];
  const rv = cfg.rulesVersion;
  const base = `${a.questionId}:c${a.cycle}`;
  if (a.result === 'skipped') return g;
  const isSelf = a.result.startsWith('self_') || (a.result === 'dont_know' && a.gradingOrigin === 'self');
  if (activity === 'flashcards' || isSelf) {
    // Meaningful review = reveal + a submitted rating, the first in this card's cycle,
    // and (with the daily taper) one of the reviews that earns a point.
    if (flashcardNth !== undefined && (!a.firstInCycle || !flashcardPointDue(flashcardNth, cfg))) return g;
    g.push({ key: `fc:${base}`, delta: cfg.events.flashcardReview, reason: 'flashcard_review', label: 'Flashcard reviewed', rulesVersion: rv, attemptId: a.id, sessionId: a.sessionId });
    return g;
  }
  if (a.result === 'dont_know') return g; // "I don't know" is honest, but not an attempt to answer
  g.push({ key: `attempt:${base}`, delta: cfg.events.quizAttempt, reason: 'quiz_attempt', label: 'Question attempted', rulesVersion: rv, attemptId: a.id, sessionId: a.sessionId });
  if (a.result === 'correct' && a.firstInCycle && !a.assisted) {
    g.push({ key: `correct:${base}`, delta: cfg.events.independentCorrect, reason: 'independent_correct', label: 'Correct on your own', rulesVersion: rv, attemptId: a.id, sessionId: a.sessionId });
    if (recovered) g.push({ key: `recover:${base}`, delta: cfg.events.recoveryBonus, reason: 'recovery_bonus', label: 'Fixed an earlier mistake', rulesVersion: rv, attemptId: a.id, sessionId: a.sessionId });
  }
  return g;
}

/**
 * Learner corrected an incorrect grade to correct. Grants the independent-correct
 * point only if the original attempt would have qualified, via the same key, so
 * nothing already granted is re-issued.
 */
export function grantsForCorrection(a: Attempt, recoveredEligible: boolean, cfg: RewardsConfig = rewardsConfig): Grant[] {
  if (!a.firstInCycle || a.assisted) return [];
  const base = `${a.questionId}:c${a.cycle}`;
  const g: Grant[] = [
    { key: `correct:${base}`, delta: cfg.events.independentCorrect, reason: 'grade_correction', label: 'Grade corrected', rulesVersion: cfg.rulesVersion, attemptId: a.id, sessionId: a.sessionId },
  ];
  if (recoveredEligible) g.push({ key: `recover:${base}`, delta: cfg.events.recoveryBonus, reason: 'recovery_bonus', label: 'Fixed an earlier mistake', rulesVersion: cfg.rulesVersion, attemptId: a.id, sessionId: a.sessionId });
  return g;
}

export interface SessionStats { distinctValid: number; distinctFresh: number; finishedSelection: boolean; endedVoluntarily: boolean; openEnded: boolean }

export function sessionStats(attempts: Attempt[], opts: { finishedSelection: boolean; endedVoluntarily: boolean; openEnded: boolean }): SessionStats {
  const valid = new Set<string>();
  const fresh = new Set<string>();
  for (const a of attempts) {
    if (a.result === 'skipped') continue;
    valid.add(a.questionId);
    if (a.firstInCycle) fresh.add(a.questionId);
  }
  return { distinctValid: valid.size, distinctFresh: fresh.size, ...opts };
}

/** `flashcardDay`: for a flashcard session, the local day (YYYY-MM-DD); its bonus is then paid once a day. */
export function sessionBonus(sessionId: string, st: SessionStats, cfg: RewardsConfig = rewardsConfig, flashcardDay?: string): Grant | null {
  const complete = st.finishedSelection || (st.openEnded && st.endedVoluntarily);
  if (!complete) return null;
  if (st.distinctValid < cfg.session.minDistinctAttempts) return null;
  if (st.distinctFresh < cfg.session.minFreshAttempts) return null;
  if (flashcardDay) return { key: `session-flashcards:${flashcardDay}`, delta: cfg.events.sessionComplete, reason: 'session_complete', label: 'Flashcard session completed (once a day)', rulesVersion: cfg.rulesVersion, sessionId };
  return { key: `session:${sessionId}`, delta: cfg.events.sessionComplete, reason: 'session_complete', label: 'Session completed', rulesVersion: cfg.rulesVersion, sessionId };
}

/** Completion amount for the nth (0-based) time; the last amount repeats. */
export const tierAmount = (tiers: number[], n: number) => tiers[Math.min(n, tiers.length - 1)] ?? 0;

/**
 * Training Ground bonuses when a pack's practice set is finished: a completion
 * bonus that starts big and gets smaller each time, and a one-time bonus for the
 * first set of perfectMinQuestions+ answered all right on the first try.
 */
export function trainingSessionGrants(packId: string, sessionId: string, st: { distinctValid: number; finished: boolean; allRight: boolean; questions: number }, prior: { completions: number; perfect: boolean }, cfg: RewardsConfig = rewardsConfig): Grant[] {
  const tg = cfg.trainingGround;
  const rv = cfg.rulesVersion;
  if (!st.finished || st.distinctValid < cfg.session.minDistinctAttempts) return [];
  const n = prior.completions;
  const g: Grant[] = [{ key: `tg-done:${packId}:${n}`, delta: tierAmount(tg.completion, n), reason: 'training_complete', label: n === 0 ? 'Training Ground: first time through!' : 'Training Ground practice finished', rulesVersion: rv, sessionId, ref: packId }];
  if (st.allRight && st.questions >= tg.perfectMinQuestions && !prior.perfect) g.push({ key: `tg-perfect:${packId}`, delta: tg.perfect, reason: 'training_complete', label: 'Training Ground: first perfect set (100%)!', rulesVersion: rv, sessionId, ref: packId });
  return g;
}

export function balanceOf(entries: Pick<LedgerEntry, 'delta'>[]): { balance: number; totalEarned: number; totalSpent: number } {
  let earned = 0, spent = 0;
  for (const e of entries) { if (e.delta >= 0) earned += e.delta; else spent -= e.delta; }
  return { balance: earned - spent, totalEarned: earned, totalSpent: spent };
}

/** Card prices go by card style, except Questionably Legendary cards, which have their own price in any style. */
export const LEGENDARY_PRICE_KEY = 'legendary';
export function priceKey(card: { format: string; rarity?: string | null }): string {
  return card.rarity === 'legendary' ? LEGENDARY_PRICE_KEY : card.format;
}

/** Default card prices from rewards.v1.json, before any admin change. */
export function defaultDirectPrice(format: string, cfg: RewardsConfig = rewardsConfig): number {
  const p = cfg.shop.directPrice as Record<string, number>;
  return p[format] ?? p._default;
}

export function directPrice(format: string, cfg: RewardsConfig = rewardsConfig): number {
  const o = cfg === rewardsConfig ? shopPrices().cards[format] : undefined;
  if (o !== undefined) return o;
  const p = cfg.shop.directPrice as Record<string, number>;
  return p[format] ?? p._default;
}

/** Default trade-in values from rewards.v1.json, before any admin change. */
export function defaultExchangeValue(format: string, cfg: RewardsConfig = rewardsConfig): number {
  const p = cfg.shop.exchangeValue as Record<string, number>;
  return p[format] ?? p._default;
}

export function exchangeValue(format: string, cfg: RewardsConfig = rewardsConfig): number {
  const o = cfg === rewardsConfig ? shopPrices().exchange[format] : undefined;
  if (o !== undefined) return o;
  const p = cfg.shop.exchangeValue as Record<string, number>;
  return p[format] ?? p._default;
}
