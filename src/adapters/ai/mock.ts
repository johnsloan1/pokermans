import type { AiProvider, DraftConcept, DraftQuestion, ExtractInput, ExtractOutput, GenerateInput, GenerateOutput } from './provider';
import { MAX_PAGE_TEXT, ProviderError } from './provider';

/**
 * MOCK PROVIDER — NOT AI.
 * Deterministic, local, no network. It cannot read images: photographed pages
 * come back flagged as needing text. Drafts are produced from text with simple
 * sentence patterns so the review workflow can be exercised end to end.
 */
export const MOCK_PROMPT_VERSION = 'mock-gen-2';

const STOP = new Set('the a an and or of to in on for with by from as at is are was were be been it its this that these those which who whom their there they he she we you i not no but if then than so such into also can may will would should has have had do does did'.split(' '));

const BULLET = /^\s*(?:[-•*▪◦–—]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/i;

/** Lines, with bullets removed; a line wrapped mid-sentence (next starts lowercase) is joined back up. */
export function splitLines(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const bullet = BULLET.test(raw);
    const line = raw.replace(BULLET, '').replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const prev = lines[lines.length - 1];
    if (prev !== undefined && !bullet && /^[a-z(]/.test(line) && !/[.!?:]$/.test(prev)) lines[lines.length - 1] = `${prev} ${line}`;
    else lines.push(line);
  }
  return lines;
}

export function splitSentences(text: string): string[] {
  return splitLines(text)
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/))
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 300 && /[a-z]/i.test(s));
}

const ASKS = /^(?:name|list|explain|describe|compare|contrast|identify|define|discuss|summari[sz]e|why|how|what|which|who|whom|whose|when|where|give|state|outline|write|consider|think|note|remember|review|be able|know|make sure|study|look|read|answer|complete|fill|match|label|draw|trace|analy[sz]e|evaluate|predict|recall|choose|circle|underline|use|try|practice|focus|pay attention)\b/i;

/** A study-guide prompt or instruction ("Name the two halves of…", "Why did…?"), not a fact to quiz on. */
export function isPromptLike(s: string): boolean {
  const t = s.trim();
  return /\?\s*$/.test(t) || ASKS.test(t) || /_{2,}/.test(t);
}

/** "Term: meaning" or "Term – meaning" lines, common in study guides. */
export function termLine(line: string): { term: string; def: string } | null {
  const m = line.match(/^([A-Z0-9][\w'’ ()-]{0,40}?)\s*(?::|\s[–—-]\s)\s*(.{8,220})$/);
  if (!m) return null;
  const term = m[1].trim();
  if (term.split(/\s+/).length > 5 || ASKS.test(term) || isPromptLike(m[2])) return null;
  return { term, def: m[2].trim().replace(/[.;]$/, '') };
}

function keyTerm(sentence: string): string | null {
  // Prefer a capitalised multi-word name not at sentence start, else the longest content word.
  const names = [...sentence.slice(1).matchAll(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b/g)].map((m) => m[1]).filter((n) => !STOP.has(n.toLowerCase()));
  if (names.length) return names.sort((a, b) => b.length - a.length)[0];
  const words = sentence.match(/[A-Za-z][A-Za-z-]{5,}/g) ?? [];
  const content = words.filter((w) => !STOP.has(w.toLowerCase()));
  return content.length ? content.sort((a, b) => b.length - a.length || a.localeCompare(b))[0] : null;
}

function definition(sentence: string): { term: string; def: string } | null {
  const m = sentence.match(/^(?:The |A |An )?([A-Za-z][A-Za-z -]{1,40}?) (?:is|are|was|were|means|refers to) (.{8,220})[.!?]$/);
  if (!m) return null;
  const term = m[1].trim();
  const words = term.split(/\s+/);
  // Only short noun phrases ("Kinetic energy"), not clauses ("In a closed system the total momentum").
  if (words.length > 3 || STOP.has(words[0].toLowerCase()) || /^(in|on|at|for|during|when|if|because|after|before)$/i.test(words[0])) return null;
  return { term, def: m[2].trim() };
}

export class MockProvider implements AiProvider {
  id = 'mock';
  label = 'Mock generator (not AI)';
  local = true;
  capabilities = { readsImages: false, isRealAi: false, note: 'Local test stand-in. Cannot read photos. Makes simple questions from text by pattern-matching sentences. Not a real AI integration.' };

  async status() { return { ready: true, message: 'Mock provider: local, no network, not AI.' }; }

  async extractPage(input: ExtractInput, signal?: AbortSignal): Promise<ExtractOutput> {
    if (signal?.aborted) throw new ProviderError('Cancelled', 'cancelled');
    if (input.existingText.trim().length >= 40) {
      return { text: input.existingText.slice(0, MAX_PAGE_TEXT), confidence: 0.95, warnings: [] };
    }
    if (input.image) {
      return { text: input.existingText, confidence: 0, warnings: ['Mock provider cannot read images. Type or paste this page\'s text, or use a real vision provider once one is configured.'] };
    }
    return { text: input.existingText, confidence: 0.2, warnings: ['Very little text found on this page.'] };
  }

  async generateDrafts(input: GenerateInput, signal?: AbortSignal): Promise<GenerateOutput> {
    const concepts: DraftConcept[] = [];
    const questions: DraftQuestion[] = [];
    const warnings: string[] = [];
    const seenPrompts = new Set<string>();
    for (const page of input.pages) {
      if (signal?.aborted) throw new ProviderError('Cancelled', 'cancelled');
      const text = page.text.slice(0, MAX_PAGE_TEXT);
      // "Term: meaning" lines become flashcards; everything else is split into sentences.
      const termLines = splitLines(text).map((l) => ({ l, d: termLine(l) })).filter((x) => x.d);
      const termSet = new Set(termLines.map((x) => x.l));
      const sentences = [...termLines.map((x) => x.l), ...splitSentences(text).filter((s) => !termSet.has(s) && !isPromptLike(s))];
      if (!sentences.length) { warnings.push(`Page ${page.index}: no usable sentences.`); continue; }
      // Scale with the material: about one question per usable sentence, capped per page.
      for (const s of sentences.slice(0, 20)) {
        const ref = { sourceId: page.sourceId, pageId: page.pageId, excerpt: s.slice(0, 200) };
        const d = termLine(s) ?? definition(s);
        const term = d?.term ?? keyTerm(s);
        if (!term) continue;
        const conceptKey = `${page.pageId}:${term.toLowerCase()}`;
        if (!concepts.some((c) => c.key === conceptKey)) concepts.push({ key: conceptKey, title: term, refs: [ref] });
        let q: DraftQuestion;
        if (d) {
          q = { conceptKey, mode: 'flashcard', prompt: `What ${/s$/.test(d.term) && !/(ss|is|us)$/i.test(d.term) ? 'are' : 'is'} ${d.term}?`, answer: d.def, rationale: s, refs: [ref], confidence: 0.75, difficulty: 1 };
        } else {
          const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
          if (!re.test(s)) continue;
          q = { conceptKey, mode: 'cloze', prompt: s.replace(re, '____'), answer: term, rationale: s, refs: [ref], confidence: 0.55, difficulty: 2 };
        }
        if (seenPrompts.has(q.prompt)) continue;
        seenPrompts.add(q.prompt);
        questions.push(q);
      }
    }
    const first = input.pages.map((p) => splitSentences(p.text)[0]).filter(Boolean).slice(0, 3);
    return { summary: first.length ? `[Mock summary — first sentences of each page] ${first.join(' ')}` : '', concepts, questions, warnings };
  }

  async alternativeWording(input: { prompt: string; answer: string; mode: DraftQuestion['mode']; sourceText: string }): Promise<DraftQuestion | null> {
    if (input.mode === 'cloze') return null;
    return { conceptKey: '', mode: 'flashcard', prompt: `In your own words: ${input.prompt.replace(/\?$/, '')}?`, answer: input.answer, refs: [], confidence: 0.5 };
  }

  async tutor(input: { question: string; pages: { pageId: string; sourceId: string; text: string }[] }) {
    const words = new Set(input.question.toLowerCase().match(/[a-z]{4,}/g) ?? []);
    let best: { score: number; page?: (typeof input.pages)[number]; sentence?: string } = { score: 0 };
    for (const p of input.pages) for (const s of splitSentences(p.text)) {
      const score = (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => words.has(w)).length;
      if (score > best.score) best = { score, page: p, sentence: s };
    }
    if (!best.page) return { answer: '[Mock tutor] I couldn\'t find anything in your sources about that.', refs: [], outsideSource: false };
    return { answer: `[Mock tutor — keyword match, not AI] The closest line in your source says: "${best.sentence}"`, refs: [{ sourceId: best.page.sourceId, pageId: best.page.pageId, excerpt: best.sentence }], outsideSource: false };
  }
}

export const mockProvider = new MockProvider();
