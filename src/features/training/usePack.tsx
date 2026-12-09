import { useEffect, useState } from 'react';
import { useApp } from '../../app/store';
import { AssetImage } from '../../components/art';
import { loadPack, loadedPack, packInfo, type TrainingPack } from '../../domain/training';

/** The pack, downloading it the first time. undefined while loading, null if it failed. */
export function usePack(id: string | null | undefined): { pack: TrainingPack | undefined | null; retry: () => void } {
  const [state, setState] = useState<{ id?: string; pack?: TrainingPack | null }>(() => (id ? { id, pack: loadedPack(id) } : {}));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    const have = loadedPack(id);
    if (have) { setState({ id, pack: have }); return; }
    let live = true;
    setState({ id, pack: undefined });
    loadPack(id).then((p) => { if (live) setState({ id, pack: p }); }, () => { if (live) setState({ id, pack: null }); });
    return () => { live = false; };
  }, [id, attempt]);
  return { pack: id && state.id === id ? state.pack : id ? loadedPack(id) : undefined, retry: () => setAttempt((n) => n + 1) };
}

const LINES = [
  'Unrolling the maps…', 'Polishing the beakers…', 'Sharpening every pencil in Texas…', 'Counting the electrons twice…',
  'Folding the map the wrong way…', 'Asking the mitochondria for more power…', 'Finding where we left the Rio Grande…',
];

/** Shown while a pack downloads (first visit only; after that it's on the device). */
export function PackLoading({ id, failed, onRetry }: { id: string; failed?: boolean; onRetry?: () => void }) {
  const { catalog } = useApp();
  const [n, setN] = useState(() => Math.floor(Math.random() * LINES.length));
  useEffect(() => { const t = setInterval(() => setN((x) => (x + 1) % LINES.length), 1800); return () => clearInterval(t); }, []);
  const title = packInfo(id)?.title ?? 'this pack';
  return (
    <div className="panel tg-loading" role="status" aria-live="polite">
      <AssetImage catalog={catalog} assetId="UI-TRAINING-LOADING" alt="" className="tg-loading-img" eager
        fallback={<AssetImage catalog={catalog} assetId="SHARED-QUESTIONABALL" alt="" className="tg-loading-ball" eager fallback={<span className="tg-loading-ball">◎</span>} />} />
      {failed
        ? <><strong>Couldn’t download {title}.</strong><span className="small muted">Check the connection and try again.</span>{onRetry && <button className="btn" onClick={onRetry}>Try again</button>}</>
        : <><strong>Getting {title} ready…</strong><span className="small muted">{LINES[n]}</span><span className="small muted">It only takes this long the first time.</span></>}
    </div>
  );
}
