import { ApiError, call, type Api } from '../sync/api';
import type { AiProvider, DraftQuestion, GenerateInput, GenerateOutput, KeyAnswer, KeyInput, MoreInput, MoreOutput, ReviewInput, ReviewPage } from './provider';
import { ProviderError } from './provider';
import { pictureBase64 } from '../ocr/claude';
import { bare } from '../../domain/sources/review';
import { normEvidence } from '../evidence';
import type { AnswerBasis, QuestionMode, SourceRef } from '../../domain/study/types';

/**
 * CLAUDE QUESTION WRITER — real AI (Claude by Anthropic), run on the PokerMans server.
 * The browser sends the unit name and the page text to the server, which holds the
 * API key and asks Claude. No player name or other game data is sent. Only used
 * after the player agrees (settings.aiConsent[CLAUDE_WRITER_ID]).
 */
export const CLAUDE_WRITER_ID = 'claude-writer';
export const CLAUDE_PROMPT_VERSION = 'claude-writer-4';

const MODES: QuestionMode[] = ['flashcard', 'mcq', 'tf', 'cloze', 'short'];

interface Written { concept: string; mode: string; prompt: string; answer: string; accepted: string[]; choices: string[]; rationale: string; difficulty: number; page: string; excerpt: string }

interface Reviewed extends Written { review: string; number: string; basis: 'page' | 'notes' | 'general'; sourcePage: string; needsPicture: boolean; agreed: boolean; otherAnswer: string }

/** `pictures`: also send the pictures of review pages (graphs, tables). Only when the player agreed to send page photos. */
export function claudeWriter(api: Api, opts: { pictures?: boolean } = {}): AiProvider {
  const ask = async <T,>(path: string, json: unknown, signal?: AbortSignal): Promise<T> => {
    let res: Response;
    try {
      res = await call(api, 'POST', path, { json });
    } catch (e) {
      if (signal?.aborted) throw new ProviderError('Cancelled', 'cancelled');
      throw new ProviderError(e instanceof ApiError && e.status === 0 ? "Can't reach the server (offline?)." : (e as Error).message, 'network');
    }
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new ProviderError(data.error ?? `Claude couldn't do this (${res.status}).`, res.status === 429 ? 'rate_limited' : res.status === 503 ? 'not_configured' : 'network');
    return data;
  };
  const pagesFor = (pages: ReviewPage[]) => Promise.all(pages.map(async (p) => ({
    pageId: p.pageId, index: p.index, text: p.text.slice(0, 12_000),
    // A picture that can't be prepared is left out; questions that need it are skipped.
    image: opts.pictures && p.image ? await pictureBase64(p.image).catch(() => undefined) : undefined,
  })));
  return {
    id: CLAUDE_WRITER_ID,
    label: 'Claude question writer (AI)',
    local: false,
    capabilities: { readsImages: false, isRealAi: true, note: 'Writes practice questions from your pages with Claude by Anthropic, on the PokerMans server. Only the page text and unit name are sent.' },
    async status() { return { ready: true, message: 'Claude question writer' }; },
    // Reading photos is done separately (on this device or with the Claude photo reader).
    async extractPage(input) { return { text: input.existingText, confidence: input.existingText.trim() ? 0.9 : 0, warnings: [] }; },
    async generateDrafts(input: GenerateInput, signal?: AbortSignal): Promise<GenerateOutput> {
      const pages = input.pages.map((p) => ({ pageId: p.pageId, index: p.index, text: p.text.slice(0, 12_000) }));
      const data = await ask<{ summary?: string; concepts?: { key: string; title: string; page: string }[]; questions?: Written[] }>('/api/ai/make-questions', { unitName: input.unitName, pages }, signal);
      const srcOf = new Map(input.pages.map((p) => [p.pageId, p.sourceId]));
      const ref = (pageId: string, excerpt?: string) => ({ sourceId: srcOf.get(pageId)!, pageId, excerpt: excerpt || undefined });
      const questions: DraftQuestion[] = (data.questions ?? [])
        .filter((q) => srcOf.has(q.page) && MODES.includes(q.mode as QuestionMode))
        .map((q) => ({
          conceptKey: q.concept,
          // Typed answers must be short enough to recall exactly; longer ones become self-marked flashcards.
          mode: ((q.mode === 'short' || q.mode === 'cloze') && words(q.answer) > 3 ? 'flashcard' : q.mode) as QuestionMode,
          prompt: q.prompt,
          answer: q.mode === 'tf' ? q.answer.trim().toLowerCase() : q.answer,
          accepted: q.accepted.length ? q.accepted : undefined,
          choices: q.mode === 'mcq' ? q.choices : undefined,
          rationale: q.rationale || undefined,
          difficulty: ([1, 2, 3].includes(q.difficulty) ? q.difficulty : 1) as 1 | 2 | 3,
          refs: [ref(q.page, q.excerpt)],
          confidence: 0.9,
        }));
      return {
        summary: data.summary ?? '',
        concepts: (data.concepts ?? []).filter((c) => srcOf.has(c.page)).map((c) => ({ key: c.key, title: c.title, refs: [ref(c.page)] })),
        questions,
        warnings: [],
      };
    },
    async answerReview(input: ReviewInput, signal?: AbortSignal): Promise<GenerateOutput> {
      const data = await ask<{ concepts?: { key: string; title: string; page: string }[]; questions?: Reviewed[] }>('/api/ai/answer-review', {
        subjectName: input.subjectName, unitName: input.unitName, pages: await pagesFor(input.pages),
        notes: input.notes.map((n) => ({ pageId: n.pageId, index: n.index, text: n.text })),
      }, signal);
      const all = new Map([...input.notes, ...input.pages].map((p) => [p.pageId, p]));
      const questions: DraftQuestion[] = (data.questions ?? []).filter((q) => all.has(q.page) && MODES.includes(q.mode as QuestionMode)).map((q) => {
        const own: SourceRef = { sourceId: all.get(q.page)!.sourceId, pageId: q.page };
        // "From your notes" has to be provable: the quoted words must be on that page.
        // If they aren't, the answer counts as general knowledge and is labelled so.
        const src = all.get(q.sourcePage);
        const proven = q.basis !== 'general' && !!src && bare(q.excerpt).length > 0 && bare(src.text).includes(bare(q.excerpt));
        const basis: AnswerBasis = proven || (q.basis === 'page' && q.needsPicture) ? q.basis : 'general';
        const quote = proven && normEvidence(src!.text).includes(normEvidence(q.excerpt)) ? q.excerpt : undefined;
        const from: SourceRef[] = proven && src!.pageId !== q.page ? [{ sourceId: src!.sourceId, pageId: src!.pageId, excerpt: quote }, own] : [{ ...own, excerpt: proven ? quote : undefined }];
        return {
          conceptKey: q.concept,
          mode: ((q.mode === 'short' || q.mode === 'cloze') && words(q.answer) > 3 ? 'flashcard' : q.mode) as QuestionMode,
          prompt: q.prompt, answer: q.mode === 'tf' ? q.answer.trim().toLowerCase() : q.answer,
          accepted: q.accepted.length ? q.accepted : undefined, choices: q.mode === 'mcq' ? q.choices : undefined,
          rationale: q.rationale || undefined, difficulty: ([1, 2, 3].includes(q.difficulty) ? q.difficulty : 1) as 1 | 2 | 3,
          refs: from, confidence: q.basis === 'general' ? 0.8 : 0.9, answerBasis: basis,
          review: q.review || q.number ? { title: q.review, number: q.number } : undefined,
          // A page that shows its own answers can't be shown with the question.
          pagePicture: q.needsPicture && q.basis !== 'page' ? q.page : undefined,
          problem: !q.agreed ? `Claude worked this out twice and got two answers${q.otherAnswer ? ` (the other: ${q.otherAnswer})` : ''}`
            : q.needsPicture && q.basis === 'page' ? 'It needs a picture that also shows the answer' : undefined,
        };
      });
      return { summary: '', concepts: (data.concepts ?? []).filter((c) => all.has(c.page)).map((c) => ({ key: c.key, title: c.title, refs: [{ sourceId: all.get(c.page)!.sourceId, pageId: c.page }] })), questions, warnings: [] };
    },
    async applyKey(input: KeyInput, signal?: AbortSignal): Promise<KeyAnswer[]> {
      const data = await ask<{ matches?: { id: string; answer: string; accepted: string[]; page: string }[] }>('/api/ai/apply-key', { pages: await pagesFor(input.pages), questions: input.questions }, signal);
      return (data.matches ?? []).map((m) => ({ id: m.id, answer: m.answer, accepted: m.accepted, pageId: m.page }));
    },
    async findSections(pages, signal) {
      return (await ask<{ sections?: { title: string; from: number; to: number }[] }>('/api/ai/find-sections', { pages: pages.map((p) => ({ index: p.index, text: p.text.slice(0, 300) })) }, signal)).sections ?? [];
    },
    async moreQuestions(input: MoreInput, signal?: AbortSignal): Promise<MoreOutput[]> {
      return (await ask<{ questions?: MoreOutput[] }>('/api/ai/more-questions', input, signal)).questions ?? [];
    },
    async alternativeWording() { return null; },
    async tutor() { throw new ProviderError('Not available', 'not_configured'); },
  };
}

export interface FixInput { unitName: string; page: { pageId: string; index: number; text: string }; question: { mode: string; prompt: string; answer: string; choices?: string[] }; /** Its answer isn't in the material. */ general?: boolean; reason: string }
export interface FixReply { verdict: 'replace' | 'drop'; explanation: string; question: Written | null }
export type Fixer = (input: FixInput) => Promise<FixReply>;

/** Sends a reported question and its page back to Claude, which rewrites it or drops it. */
export function claudeFixer(api: Api): Fixer {
  return async (input) => {
    const res = await call(api, 'POST', '/api/ai/fix-question', { json: { ...input, page: { ...input.page, text: input.page.text.slice(0, 12_000) } } });
    const data = (await res.json().catch(() => ({}))) as FixReply & { error?: string };
    if (!res.ok) throw new Error(data.error ?? `Claude couldn't review the question (${res.status}).`);
    return data;
  };
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
