import { ApiError, call, type Api } from '../sync/api';
import type { AiProvider, DraftQuestion, GenerateInput, GenerateOutput } from './provider';
import { ProviderError } from './provider';
import type { QuestionMode } from '../../domain/study/types';

/**
 * CLAUDE QUESTION WRITER — real AI (Claude by Anthropic), run on the PokerMans server.
 * The browser sends the unit name and the page text to the server, which holds the
 * API key and asks Claude. No player name or other game data is sent. Only used
 * after the player agrees (settings.aiConsent[CLAUDE_WRITER_ID]).
 */
export const CLAUDE_WRITER_ID = 'claude-writer';
export const CLAUDE_PROMPT_VERSION = 'claude-writer-3';

const MODES: QuestionMode[] = ['flashcard', 'mcq', 'tf', 'cloze', 'short'];

interface Written { concept: string; mode: string; prompt: string; answer: string; accepted: string[]; choices: string[]; rationale: string; difficulty: number; page: string; excerpt: string }

export function claudeWriter(api: Api): AiProvider {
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
      let res: Response;
      try {
        res = await call(api, 'POST', '/api/ai/make-questions', { json: { unitName: input.unitName, pages } });
      } catch (e) {
        if (signal?.aborted) throw new ProviderError('Cancelled', 'cancelled');
        throw new ProviderError(e instanceof ApiError && e.status === 0 ? "Can't reach the server (offline?)." : (e as Error).message, 'network');
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string; summary?: string; concepts?: { key: string; title: string; page: string }[]; questions?: Written[] };
      if (!res.ok) throw new ProviderError(data.error ?? `Claude couldn't write questions (${res.status}).`, res.status === 429 ? 'rate_limited' : res.status === 503 ? 'not_configured' : 'network');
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
    async alternativeWording() { return null; },
    async tutor() { throw new ProviderError('Not available', 'not_configured'); },
  };
}

export interface FixInput { unitName: string; page: { pageId: string; index: number; text: string }; question: { mode: string; prompt: string; answer: string; choices?: string[] }; reason: string }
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
