import { useState } from 'react';
import { Modal } from '../../components/cards/CardInspect';
import type { Concept, Question, QuestionMode } from '../../domain/study/types';
import { validateQuestion } from '../../domain/study/grading';

const MODES: { id: QuestionMode; label: string }[] = [
  { id: 'flashcard', label: 'Flashcard (self-check)' },
  { id: 'mcq', label: 'Multiple choice' },
  { id: 'tf', label: 'True / false' },
  { id: 'short', label: 'Short answer' },
  { id: 'cloze', label: 'Fill in the blank (use ____)' },
];

export type QuestionDraft = Pick<Question, 'mode' | 'prompt' | 'answer' | 'accepted' | 'choices' | 'rationale' | 'hint' | 'difficulty' | 'conceptIds'>;

export function QuestionEditor({ initial, concepts, title, onSave, onClose }: { initial?: Partial<Question>; concepts: Concept[]; title: string; onSave: (q: QuestionDraft) => Promise<void>; onClose: () => void }) {
  const [mode, setMode] = useState<QuestionMode>(initial?.mode ?? 'flashcard');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [answer, setAnswer] = useState(initial?.answer ?? '');
  const [accepted, setAccepted] = useState((initial?.accepted ?? []).join(' | '));
  const [choices, setChoices] = useState((initial?.choices ?? []).join('\n'));
  const [rationale, setRationale] = useState(initial?.rationale ?? '');
  const [hint, setHint] = useState(initial?.hint?.startsWith('Flagged automatically') ? '' : initial?.hint ?? '');
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(initial?.difficulty ?? 2);
  const [conceptId, setConceptId] = useState(initial?.conceptIds?.[0] ?? '');
  const [newConcept, setNewConcept] = useState('');
  const [busy, setBusy] = useState(false);

  const draft: QuestionDraft & { newConcept?: string } = {
    mode, prompt: prompt.trim(), answer: mode === 'tf' ? answer.trim().toLowerCase() : answer.trim(),
    accepted: accepted.split('|').map((s) => s.trim()).filter(Boolean),
    choices: mode === 'mcq' ? choices.split('\n').map((s) => s.trim()).filter(Boolean) : undefined,
    rationale: rationale.trim() || undefined, hint: hint.trim() || undefined, difficulty,
    conceptIds: conceptId ? [conceptId] : [],
  };
  const problems = validateQuestion(draft);

  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if (problems.length) return;
        setBusy(true);
        try { await onSave({ ...draft, ...(newConcept.trim() ? { newConcept: newConcept.trim() } : {}) } as QuestionDraft); onClose(); } finally { setBusy(false); }
      }}>
        <div><label htmlFor="qe-mode">Type</label>
          <select id="qe-mode" value={mode} onChange={(e) => setMode(e.target.value as QuestionMode)}>{MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></div>
        <div><label htmlFor="qe-prompt">Question / front</label><textarea id="qe-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} required /></div>
        {mode === 'mcq' && <div><label htmlFor="qe-choices">Choices (one per line, include the correct one exactly once)</label><textarea id="qe-choices" value={choices} onChange={(e) => setChoices(e.target.value)} /></div>}
        {mode === 'tf'
          ? <fieldset><legend>Answer</legend><div className="choice-list">{['true', 'false'].map((v) => <label key={v}><input type="radio" name="tf" checked={answer.toLowerCase() === v} onChange={() => setAnswer(v)} /><span>{v}</span></label>)}</div></fieldset>
          : <div><label htmlFor="qe-answer">{mode === 'mcq' ? 'Correct choice (exactly as written above)' : 'Answer / back'}</label><input id="qe-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} /></div>}
        {(mode === 'short' || mode === 'cloze') && <div><label htmlFor="qe-acc">Other accepted answers (separate with |)</label><input id="qe-acc" value={accepted} onChange={(e) => setAccepted(e.target.value)} /></div>}
        <div><label htmlFor="qe-why">Explanation (why)</label><textarea id="qe-why" value={rationale} onChange={(e) => setRationale(e.target.value)} /></div>
        <div><label htmlFor="qe-hint">Optional hint</label><input id="qe-hint" value={hint} onChange={(e) => setHint(e.target.value)} /></div>
        <div className="grid-2">
          <div><label htmlFor="qe-diff">Difficulty</label><select id="qe-diff" value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value) as 1 | 2 | 3)}><option value={1}>Easier</option><option value={2}>Medium</option><option value={3}>Harder</option></select></div>
          <div><label htmlFor="qe-con">Concept</label>
            <select id="qe-con" value={conceptId} onChange={(e) => setConceptId(e.target.value)}><option value="">(none / new below)</option>{concepts.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
            {!conceptId && <input aria-label="New concept name" placeholder="New concept name (optional)" value={newConcept} onChange={(e) => setNewConcept(e.target.value)} style={{ marginTop: 6 }} />}
          </div>
        </div>
        {problems.length > 0 && <ul className="notice danger small">{problems.map((p, i) => <li key={i}>{p.message}</li>)}</ul>}
        <div className="row gap"><button className="btn primary" disabled={busy || problems.length > 0}>Save</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

/** CSV: mode,prompt,answer,accepted,choices,rationale  (accepted/choices separated by |) or JSON array of the same fields. */
export function parseQuestionFile(text: string, csvParse: (t: string) => string[][]): { rows: QuestionDraft[]; errors: string[] } {
  const errors: string[] = [];
  let raw: Record<string, unknown>[] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const j = JSON.parse(trimmed);
      raw = Array.isArray(j) ? j : Array.isArray(j.questions) ? j.questions : [];
      if (!raw.length) errors.push('JSON must be an array of questions or { "questions": [...] }.');
    } catch { errors.push('Not valid JSON.'); }
  } else {
    const [header, ...rows] = csvParse(text);
    const cols = (header ?? []).map((h) => h.trim().toLowerCase());
    if (!cols.includes('prompt') || !cols.includes('answer')) errors.push('CSV needs at least "prompt" and "answer" columns.');
    else raw = rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? ''])));
  }
  const rows: QuestionDraft[] = [];
  raw.slice(0, 2000).forEach((r, i) => {
    const split = (v: unknown) => (Array.isArray(v) ? v.map(String) : String(v ?? '').split('|')).map((s) => s.trim()).filter(Boolean);
    const mode = (String(r.mode ?? 'flashcard').trim().toLowerCase() || 'flashcard') as QuestionMode;
    const q: QuestionDraft = { mode, prompt: String(r.prompt ?? '').trim(), answer: String(r.answer ?? '').trim(), accepted: split(r.accepted), choices: mode === 'mcq' ? split(r.choices) : undefined, rationale: String(r.rationale ?? '').trim() || undefined, conceptIds: [] };
    const p = validateQuestion(q);
    if (p.length) errors.push(`Row ${i + 1}: ${p.map((x) => x.message).join('; ')}`);
    else rows.push(q);
  });
  return { rows, errors };
}
