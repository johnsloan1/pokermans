import { href } from '../../app/router';
import { detectPacks } from '../../domain/training';

/**
 * Shown on a study guide: Training Ground packs its pages seem to cover. Matching
 * runs on this device from the page text; nothing is sent anywhere.
 */
export function TrainingSuggestion({ text, unitId }: { text: string; unitId: string }) {
  const hits = detectPacks(text).slice(0, 3);
  if (!hits.length) return null;
  return (
    <div className="panel notice stack" style={{ gap: 6 }}>
      <strong>Picture practice for this guide</strong>
      <span className="small">This material looks like it covers things best learned on a picture. Practice them in the Training Ground, or add them to this unit:</span>
      <div className="row gap">
        {hits.map(({ pack }) => (
          <a key={pack.id} className="btn" href={href(`training/${pack.id}?tab=add&unit=${unitId}`)}>
            {pack.icon} {pack.title}
          </a>
        ))}
      </div>
    </div>
  );
}
