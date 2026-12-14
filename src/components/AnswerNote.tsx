import { useEffect, useState } from 'react';
import { useApp } from '../app/store';
import { blobUrl } from '../adapters/storage/queries';
import { getPage } from '../adapters/storage/queries';
import type { Question } from '../domain/study/types';

/** Says where a review question's answer came from. Nothing for ordinary questions and answers printed on the page. */
export function AnswerNote({ q }: { q: Question }) {
  if (q.answerBasis === 'general') return <span className="answer-note general">Answered by Claude, not from your notes. Check it against what you learned in class.</span>;
  if (q.answerBasis === 'notes') return <span className="answer-note">Answer found by Claude in your notes.</span>;
  if (q.answerBasis === 'key') return <span className="answer-note">✓ From your answer key.</span>;
  return null;
}

/** The page with the graph or drawing a question is about. */
export function PagePicture({ pageId }: { pageId: string }) {
  const { db } = useApp();
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let live = true, made: string | null = null;
    (async () => {
      const p = await getPage(db, pageId);
      made = p ? await blobUrl(db, p.imageBlobId) : null;
      if (live) setUrl(made); else if (made) URL.revokeObjectURL(made);
    })();
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [db, pageId]);
  if (url === undefined) return null;
  if (!url) return <p className="notice small">This question needs a picture from your page, but the picture isn't on this device.</p>;
  return (
    <figure className={`page-picture ${big ? 'big' : ''}`}>
      <button type="button" onClick={() => setBig(!big)} aria-label={big ? 'Make the page smaller' : 'Make the page bigger'}><img src={url} alt="The page this question is from. Look for the graph or drawing it asks about." /></button>
      <figcaption className="small muted">From your page. Tap it to make it {big ? 'smaller' : 'bigger'}.</figcaption>
    </figure>
  );
}
