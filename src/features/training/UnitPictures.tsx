import { useState } from 'react';
import { useApp } from '../../app/store';
import { href } from '../../app/router';
import { detectPacks } from '../../domain/training';
import { addPackFromGuide, removePack, unitPacks } from '../../adapters/pictures';
import type { Question } from '../../domain/study/types';

/**
 * Picture practice in a unit: the maps, diagrams and timelines already mixed into
 * its study rounds, and (on a guide's page) others its pages may cover, to add
 * with one tap. Matching runs on this device; nothing is sent anywhere.
 */
export function UnitPictures({ unitId, questions, guide }: { unitId: string; questions: Question[]; guide?: { sourceId: string; text: string } }) {
  const { db, refresh, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const here = unitPacks(questions, unitId);
  const more = guide ? detectPacks(guide.text).map((h) => h.pack).filter((p) => !here.some((x) => x.id === p.id)).slice(0, 3) : [];
  if (!here.length && !more.length) return null;
  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try { toast(await job()); } catch { toast('That didn’t work. Check the connection and try again.'); } finally { setBusy(false); refresh(); }
  };
  return (
    <section className="panel stack" aria-labelledby="pics-h">
      <h2 id="pics-h" style={{ margin: 0 }}>Picture practice</h2>
      {here.length > 0 && (
        <>
          <p className="small" style={{ margin: 0 }}>Part of this unit: these come up in its flashcards, quizzes, practice tests and review.</p>
          <ul className="plain">
            {here.map((p) => (
              <li key={p.id} className="row spread gap">
                <span>{p.icon} <strong>{p.title}</strong> <span className="muted small">· {p.count} question{p.count === 1 ? '' : 's'}</span></span>
                <span className="row gap-sm">
                  <a className="btn small" href={href(`training/${p.id}`)}>Explore</a>
                  <button className="btn small ghost" disabled={busy} aria-label={`Remove ${p.title} from this unit`} onClick={() => run(async () => { await removePack(db, unitId, p.id); return `${p.title} removed from this unit.`; })}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {more.length > 0 && guide && (
        <>
          <p className="small" style={{ margin: 0 }}>{here.length ? 'This guide may also cover:' : 'This guide looks like it covers things best learned on a picture. Add them to this unit:'}</p>
          <div className="row gap">
            {more.map((p) => (
              <button key={p.id} className="btn" disabled={busy} onClick={() => run(async () => { const n = await addPackFromGuide(db, guide.sourceId, p.id); return `Added ${p.title}: ${n} question${n === 1 ? '' : 's'}.`; })}>+ {p.icon} {p.title}</button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
