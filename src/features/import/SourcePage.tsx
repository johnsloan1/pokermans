import { useEffect, useRef, useState } from 'react';
import { showDate } from '../../domain/time';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import { blobUrl, jobsForSource } from '../../adapters/storage/queries';
import { pagesOf, setPageText, runIngestion, requestCancel, markPageForRegeneration } from '../../adapters/ingest';
import { getProvider, PROVIDER_LISTINGS } from '../../adapters/ai/registry';
import { MOCK_PROMPT_VERSION } from '../../adapters/ai/mock';
import { Back } from '../../components/ui';
import { ReadPhotos } from './ReadPhotos';
import { BuildPanel } from './BuildPanel';
import { UnitPictures } from '../training/UnitPictures';
import type { Question } from '../../domain/study/types';
import type { IngestionJob, Source, SourcePage as Page } from '../../domain/sources/types';

const STATUS_LABEL: Record<Page['status'], string> = { ok: 'Readable', needs_text: 'Needs text', low_confidence: 'Low confidence', unreadable: 'Unreadable' };

export function SourcePage({ sourceId, pageId, highlight, build }: { sourceId: string; pageId?: string; highlight?: string; build?: boolean }) {
  const { db, refresh, toast, version } = useApp();
  const data = useData(async (d) => ({ source: (await d.get('sources', sourceId)) as Source | undefined, pages: await pagesOf(d, sourceId), jobs: await jobsForSource(d, sourceId), questions: (await d.getAll('questions')) as Question[] }), [sourceId]);
  const [sel, setSel] = useState<string | undefined>(pageId);
  const [img, setImg] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const page = data?.pages.find((p) => p.id === (sel ?? data.pages[0]?.id));

  useEffect(() => { if (pageId) setSel(pageId); }, [pageId]);
  useEffect(() => {
    let url: string | null = null;
    if (page) blobUrl(db, page.imageBlobId).then((u) => { url = u; setImg(u); });
    setText(page?.text ?? '');
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [db, page?.id, page?.revision, version]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return null;
  if (!data.source) return <div className="panel"><Back to="library" label="Library" /><p>This source no longer exists.</p></div>;
  const { source, pages, jobs } = data;
  const job: IngestionJob | undefined = jobs.find((j) => j.providerId === 'mock');
  const provider = getProvider('mock')!;

  async function run() {
    setRunning(true);
    abortRef.current = new AbortController();
    try {
      const j = await runIngestion(db, provider, sourceId, MOCK_PROMPT_VERSION, { signal: abortRef.current.signal, onProgress: (_j, m) => setProgress(m) });
      toast(j.stage === 'review' ? `${j.draftIds.length} draft(s) ready for review` : j.stage === 'cancelled' ? 'Cancelled — finished pages kept' : 'Stopped');
    } catch (e) {
      setProgress(`Error: ${(e as Error).message}`);
    } finally { setRunning(false); refresh(); }
  }

  const renderText = (t: string) => {
    if (!highlight || !t.toLowerCase().includes(highlight.toLowerCase())) return t;
    const i = t.toLowerCase().indexOf(highlight.toLowerCase());
    return <>{t.slice(0, i)}<mark>{t.slice(i, i + highlight.length)}</mark>{t.slice(i + highlight.length)}</>;
  };

  return (
    <div>
      <Back to={`library/unit/${source.unitId}`} label="Unit" />
      <h1>{source.title} {source.demo && <span className="chip demo">DEMO text</span>}</h1>
      <p className="muted small">{pages.length} page(s) · {source.kind}{source.teacher ? ` · ${source.teacher}` : ''} · added {showDate(source.createdAt)}</p>

      {source.readyMade ? <p className="notice info">This is a ready-made question set. Its questions are already in your units, so there’s nothing to make here.</p> : <BuildPanel source={source} auto={!!build} pageCount={pages.length} onDone={() => { if (build && location.hash.startsWith('#/source/')) history.replaceState(null, '', `#/source/${sourceId}`); }} />}
      <UnitPictures unitId={source.unitId} questions={data.questions} guide={{ sourceId, text: pages.map((p) => p.text).join('\n') }} />

      <details className="panel more-tools">
        <summary><strong>More tools</strong> <span className="muted small">read single pages, run the on-device generator step by step</span></summary>
      <ReadPhotos pages={pages} current={page} job={job} />

      <section className="panel">
        <h2>Draft questions step by step (on this device)</h2>
        <ul className="plain small">
          {PROVIDER_LISTINGS.filter((p) => !p.id.endsWith('-reader')).map((p) => <li key={p.id}><strong>{p.label}</strong>{p.implemented ? '' : ' — not available'}: {p.note}</li>)}
        </ul>
        <p className="notice small">This generator runs on this device and sends nothing anywhere. It is <strong>not AI</strong>: it works from each page's text (read the photos first, above), and its questions are rough pattern-matched drafts that wait for your review here.</p>
        <div className="row gap">
          {!running && <button className="btn primary" onClick={run}>{job ? (job.stage === 'review' ? 'Process new or changed pages' : 'Resume processing') : 'Generate drafts (mock)'}</button>}
          {running && <button className="btn danger" onClick={async () => { if (job) await requestCancel(db, job.id); abortRef.current?.abort(); }}>Cancel</button>}
          {job && job.draftIds.length > 0 && <a className="btn" href={href(`review/${source.unitId}`)}>Review drafts</a>}
        </div>
        {(running || progress) && <p role="status">{progress}</p>}
        {job && <p className="small muted">Job: {job.stage} · {job.pagesExtracted.length}/{pages.length} pages read · {job.draftIds.length} drafts{job.errors.length ? ` · ${job.errors.length} note(s)` : ''}</p>}
        {job && job.errors.length > 0 && <details><summary>Processing notes</summary><ul className="small">{job.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></details>}
      </section>
      </details>

      <div className="source-view">
        <section className="panel">
          <h2>Pages</h2>
          <ol className="plain">
            {pages.map((p) => (
              <li key={p.id}>
                <button className="link-btn" onClick={() => setSel(p.id)} aria-current={p.id === page?.id ? 'true' : undefined} style={{ fontWeight: p.id === page?.id ? 700 : 400 }}>Page {p.index}{p.printedPage ? ` (printed ${p.printedPage})` : ''}</button>{' '}
                <span className={`chip ${p.status === 'ok' ? 'ok' : 'warn'}`}>{STATUS_LABEL[p.status]}</span>
              </li>
            ))}
          </ol>
          {img && page && <img src={img} alt={`Original image of page ${page.index}`} />}
          {!img && page && <p className="muted small">No image for this page (text only).</p>}
        </section>
        {page && (
          <section className="panel stack">
            <h2>Page {page.index} text</h2>
            <p className="small muted">Text source: {page.textOrigin}{page.confidence !== undefined ? ` · confidence ${Math.round(page.confidence * 100)}%` : ''}</p>
            {page.warnings?.map((w, i) => <p key={i} className="notice small">{w}</p>)}
            {highlight && <div className="source-excerpt" aria-label="Page text with the cited passage highlighted">{renderText(page.text)}</div>}
            <label htmlFor="pt">Correct or type this page's text</label>
            <textarea id="pt" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="row gap">
              <button className="btn" disabled={text === page.text} onClick={async () => {
                await setPageText(db, page.id, text);
                if (job) await markPageForRegeneration(db, job.id, page.id);
                refresh(); toast('Page text saved. Process again to draft questions from it.');
              }}>Save text</button>
              {page.status !== 'ok' && <span className="muted small">Tip: retake a clearer photo from Import → “Add to” this source, or type the key passages here.</span>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
