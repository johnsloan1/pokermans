import type { DB } from './storage/db';
import { nowIso } from './storage/db';
import { fnv1a } from './document/hash';
import { validateDraft } from './ingest';
import { CLAUDE_PROMPT_VERSION, CLAUDE_WRITER_ID, type Fixer } from './ai/claude';
import type { Question, QuestionMode } from '../domain/study/types';
import type { SourcePage } from '../domain/sources/types';

export const REPORT_REASONS = ["Doesn't make sense", 'The answer is wrong', 'Bad choices', 'Too obvious', 'Not worth studying'] as const;

export interface ReportOutcome { outcome: 'replaced' | 'dropped' | 'removed' | 'set_aside'; message: string; newId?: string }

/**
 * A player reports a question. It leaves practice at once, then goes back to
 * whatever made it:
 *  - Claude's questions go back to Claude with their page, which writes a better
 *    one on the same idea (if the idea is worth studying) or drops it.
 *  - On-device (not AI) questions that were never edited are removed.
 *  - Anything else (written or edited by the player, or Claude unavailable) is
 *    set aside in Review drafts to fix or discard.
 */
export async function reportQuestion(db: DB, questionId: string, reason: string, fixer: Fixer | null): Promise<ReportOutcome> {
  const q = (await db.get('questions', questionId)) as Question | undefined;
  if (!q) return { outcome: 'removed', message: 'That question is already gone.' };
  const setStatus = async (status: Question['status'], hint?: string) => db.put('questions', { ...q, status, hint: hint ?? q.hint, updatedAt: nowIso() });
  const ref = q.sourceRefs[0];
  const page = ref ? ((await db.get('pages', ref.pageId)) as SourcePage | undefined) : undefined;

  if (q.origin.kind === 'mock-ai' && q.revision === 1) {
    await setStatus('archived');
    return { outcome: 'removed', message: 'Removed. It came from the on-device generator, which can’t review its own questions.' };
  }
  if (q.origin.kind !== 'ai' || q.revision !== 1 || !fixer || !page?.text.trim()) {
    await setStatus('flagged', `Reported: ${reason}`);
    return { outcome: 'set_aside', message: 'Reported. It’s out of practice and waiting in Review drafts.' };
  }

  await setStatus('flagged', `Reported: ${reason}`); // out of practice while Claude looks
  const unitName = ((await db.get('units', q.unitId)) as { name: string } | undefined)?.name ?? '';
  let reply;
  try {
    reply = await fixer({ unitName, page: { pageId: page.id, index: page.index, text: page.text }, question: { mode: q.mode, prompt: q.prompt, answer: q.answer, choices: q.choices }, reason });
  } catch (e) {
    return { outcome: 'set_aside', message: `Reported. Claude couldn’t look at it right now (${(e as Error).message}), so it’s waiting in Review drafts.` };
  }
  await setStatus('archived');
  if (reply.verdict !== 'replace' || !reply.question) return { outcome: 'dropped', message: `Claude removed it: ${reply.explanation}` };

  const w = reply.question;
  const ts = nowIso();
  const typed = (w.mode === 'short' || w.mode === 'cloze') && w.answer.trim().split(/\s+/).length > 3;
  const nq: Question = {
    id: `fix-${fnv1a(`${q.id}|${w.prompt}`)}`, unitId: q.unitId, conceptIds: q.conceptIds, mode: (typed ? 'flashcard' : w.mode) as QuestionMode, prompt: w.prompt,
    answer: w.mode === 'tf' ? w.answer.trim().toLowerCase() : w.answer, accepted: w.accepted.length ? w.accepted : undefined,
    choices: w.mode === 'mcq' ? w.choices : undefined, rationale: w.rationale || undefined, difficulty: ([1, 2, 3].includes(w.difficulty) ? w.difficulty : 1) as 1 | 2 | 3,
    sourceRefs: [{ sourceId: page.sourceId, pageId: page.id, excerpt: w.excerpt || undefined }], status: 'approved', revision: 1, supersedes: q.id,
    origin: { kind: 'ai', provider: CLAUDE_WRITER_ID, promptVersion: CLAUDE_PROMPT_VERSION, jobId: q.origin.jobId, confidence: 0.9 }, createdAt: ts, updatedAt: ts,
  };
  const problems = validateDraft({ conceptKey: '', mode: nq.mode, prompt: nq.prompt, answer: nq.answer, choices: nq.choices, refs: nq.sourceRefs, confidence: 0.9 }, new Map([[page.id, page]]));
  if (problems.length) { nq.status = 'flagged'; nq.hint = `Flagged automatically: ${problems.join('; ')}`; }
  await db.put('questions', nq);
  return problems.length
    ? { outcome: 'replaced', newId: nq.id, message: `Claude wrote a new question, but it failed a check, so it’s waiting in Review drafts. ${reply.explanation}` }
    : { outcome: 'replaced', newId: nq.id, message: `Claude replaced it with a new question. ${reply.explanation}` };
}
