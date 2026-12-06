import { useMemo, useState } from 'react';
import cast from '../content/humans/HUMAN_CAST.json';
import dialogue from '../content/humans/dialogue.v1.json';
import { useApp } from '../app/store';
import { AssetImage } from './art';

export interface Human { humanId: string; name: string; role: string; screens: string[]; portraitAssetId: string; nameStatus: string; artStatus: string }
export const HUMANS: Human[] = cast.cast;

const ACCENT: Record<string, string> = {
  'HUMAN-ASH': '#c8352e', 'HUMAN-OATS': '#c9b58a', 'HUMAN-MUSTARD': '#d9a72b', 'HUMAN-BROCCOLI': '#5f8f3e',
  'HUMAN-MAYO': '#efe6c8', 'HUMAN-PEPPER': '#e0612b', 'HUMAN-PICKLES': '#2f8c86', 'HUMAN-BAGEL': '#9a6a3d',
};

export function linesFor(humanId: string, screen: string): string[] {
  const pools = (dialogue.lines as Record<string, Record<string, string[]>>)[humanId] ?? {};
  return pools[screen] ?? [];
}

export function chickapuLine(kind: 'incorrect' | 'correct' | 'session_end', seed: number): string {
  const pool = (dialogue.chickapu as Record<string, string[]>)[kind] ?? [];
  return pool[seed % pool.length] ?? '';
}

export type ChickapuMood = 'neutral' | 'happy' | 'confused' | 'shocked';

/** Chickapu saying a line, with his matching sprite when that art is approved (text alone otherwise). */
export function ChickapuSays({ mood, line }: { mood: ChickapuMood; line: string }) {
  const { catalog } = useApp();
  if (!line) return null;
  return (
    <div className="chickapu-says">
      <AssetImage catalog={catalog} assetId={`PM-C0001-SPRITE-${mood.toUpperCase()}`} alt="" className="chickapu-sprite" fallback={null} />
      <p className="small muted">{line}</p>
    </div>
  );
}

/** Neutral labelled portrait placeholder until commissioned art arrives. */
export function Portrait({ humanId, size = 64 }: { humanId: string; size?: number }) {
  const { catalog } = useApp();
  const h = HUMANS.find((x) => x.humanId === humanId);
  const color = ACCENT[humanId] ?? '#888';
  const fallback = (
    <div className="portrait" style={{ width: size, height: size, ['--accent' as string]: color }} role="img" aria-label={`${h?.name ?? humanId} (portrait pending)`} title={`${h?.name}: portrait art pending (${h?.portraitAssetId})`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="31" fill="#f3eee2" />
        <circle cx="32" cy="25" r="11" fill="rgba(0,0,0,0.18)" />
        <path d="M12 58c2-12 10-18 20-18s18 6 20 18" fill="var(--accent)" />
      </svg>
    </div>
  );
  return (
    <div className="portrait-frame" style={{ width: size, height: size }}>
      <AssetImage catalog={catalog} assetId={h?.portraitAssetId} alt={h?.name ?? humanId} fallback={fallback} />
    </div>
  );
}

/** A host's full-body pose (shown only once that art is approved). */
export function HostSprite({ humanId, pose, className = 'host-sprite' }: { humanId: string; pose: string; className?: string }) {
  const { catalog } = useApp();
  return <AssetImage catalog={catalog} assetId={`${humanId}-SPRITE-${pose.toUpperCase()}`} alt="" className={className} fallback={null} eager />;
}

/** A host speaking a line from the editable dialogue pool. Hidden in plain mode or when chatter is off. */
export function HostLine({ humanId, screen, fallback, pose }: { humanId: string; screen: string; fallback?: string; pose?: string }) {
  const { settings, catalog } = useApp();
  const lines = linesFor(humanId, screen);
  const [i, setI] = useState(() => Math.floor(Math.random() * Math.max(lines.length, 1)));
  const line = useMemo(() => lines[i % Math.max(lines.length, 1)] ?? fallback ?? '', [lines, i, fallback]);
  const h = HUMANS.find((x) => x.humanId === humanId);
  if (!settings.hostChatter || !line) return null;
  return (
    <aside className={`host-line${pose ? ' with-sprite' : ''}`} aria-label={`${h?.name} says`}>
      {pose
        ? <AssetImage catalog={catalog} assetId={`${humanId}-SPRITE-${pose.toUpperCase()}`} alt={h?.name ?? humanId} className="host-sprite" fallback={<Portrait humanId={humanId} />} />
        : <Portrait humanId={humanId} />}
      <div className="bubble">
        <strong>{h?.name}</strong>
        <p>{line}</p>
        {lines.length > 1 && <button className="link-btn small" onClick={() => setI(i + 1)}>Another line</button>}
      </div>
    </aside>
  );
}
