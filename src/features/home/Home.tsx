import { ACTIVITY_LABEL } from '../../domain/study/types';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import { loadStudy, loadPacks, activeSessions } from '../../adapters/storage/queries';
import { HostLine } from '../../components/Host';
import { isDue } from '../../domain/study/scheduler';
import { upcoming, formatDay, studyLink, comingUpUnits } from '../../domain/study/exams';
import { AssetImage } from '../../components/art';
import { Welcome, FirstUploadProgress } from '../welcome/Welcome';
import { useFirstUpload } from '../welcome/firstUpload';
import type { Source } from '../../domain/sources/types';
import type { Catalog } from '../../domain/catalog/types';

/** When this copy of the app was opened: the dates nudge waits for a later visit than the first upload. */
const OPENED_AT = new Date().toISOString();

/** Button icon: the nav art if approved, else the text symbol. */
function Ico({ catalog, art, ico }: { catalog: Catalog; art: string; ico: string }) {
  return <AssetImage catalog={catalog} assetId={art} alt="" className="btn-ico" eager fallback={<span aria-hidden="true">{ico}</span>} />;
}

/**
 * Headquarters. A new player gets the welcome page (one sign, one button). After
 * that, two things only: study what you've set up, or upload more. Everything
 * else (shop, binder, PokerDex, progress…) lives in the side bar and menu.
 */
export function Home() {
  const { settings, updateSettings, catalog } = useApp();
  const job = useFirstUpload();
  const data = useData(async (db) => ({ study: await loadStudy(db), packs: await loadPacks(db), active: await activeSessions(db), waiting: ((await db.getAll('sources')) as Source[]).filter((s) => s.waiting) }));
  if (!data) return null;
  const { study, packs, active, waiting } = data;
  const now = new Date();
  const subjects = study.subjects.filter((s) => !s.archived && !s.demo);
  const own = study.questions.filter((q) => q.origin.kind !== 'demo' && q.status !== 'archived');
  if ((!own.length && !subjects.length) || job?.running && !job.sessionId) return <Welcome />;

  const approved = study.questions.filter((q) => q.status === 'approved');
  const readyIn = (subjectId: string) => { const u = new Set(study.units.filter((x) => x.subjectId === subjectId && !x.archived).map((x) => x.id)); return approved.filter((q) => u.has(q.unitId)).length; };
  const due = approved.filter((q) => isDue(study.states.get(q.id), now));
  const drafts = study.questions.filter((q) => q.status === 'draft' || q.status === 'flagged');
  const unopened = packs.filter((p) => p.status !== 'opened');
  const soon = upcoming(study.subjects, study.units, now).slice(0, 4);
  const comingUp = comingUpUnits(study.subjects, study.units, now);
  const hasDates = subjects.some((s) => s.midtermDate || s.finalDate) || study.units.some((u) => !u.archived && u.examDate);
  const askDates = !hasDates && !settings.datesPromptDismissed && !!settings.firstUploadAt && settings.firstUploadAt < OPENED_AT;

  return (
    <div>
      <h1>Headquarters</h1>
      <HostLine humanId="HUMAN-ASH" screen="home" pose="talk" />
      <FirstUploadProgress compact />
      {!job?.running && waiting.map((s) => <p key={s.id} className="notice info"><a href={href(`source/${s.id}`)}>{s.title}</a>: {s.waiting!.pagesLeft} page{s.waiting!.pagesLeft === 1 ? '' : 's'} still to do. Claude reached its limit; the rest is made by itself once it’s available again (usually the next day). You can study what’s ready now.</p>)}

      {askDates && (
        <section className="panel notice-panel" aria-labelledby="dates-h">
          <div className="row spread"><h2 id="dates-h">When are your tests?</h2><button className="btn ghost small" onClick={() => updateSettings({ datesPromptDismissed: true })}>Not now</button></div>
          <p>Add your units and test, midterm and final dates, and PokerMans puts what's coming up first.</p>
          <a className="btn" href={href('library')}>Add units and dates</a>
        </section>
      )}

      {unopened.length > 0 && !settings.hideRewards && (
        <p className="notice info"><a href={href(`pack/${unopened[0].id}`)}>You have {unopened.length} booster pack{unopened.length === 1 ? '' : 's'} to open!</a></p>
      )}

      <div className="grid-2">
        <section className="panel stack" aria-labelledby="study-h">
          <h2 id="study-h">Study what you've set up</h2>
          {active.length > 0 && (
            <a className="btn primary big" href={href(`session/${active[0].id}`)}>▶ Continue: {ACTIVITY_LABEL[active[0].activity] ?? active[0].activity} · {active[0].cursor} done</a>
          )}
          {comingUp.length > 0
            ? <a className={`btn big ${active.length ? '' : 'primary'}`} href={href(`study?kind=units&unit=${comingUp.map(encodeURIComponent).join(',')}&activity=review`)}><Ico catalog={catalog} art="UI-ICON-NAV-STUDY" ico="✎" /> Study everything coming up</a>
            : <a className={`btn big ${active.length ? '' : 'primary'}`} href={href('study?kind=all&activity=review')}><Ico catalog={catalog} art="UI-ICON-NAV-STUDY" ico="✎" /> Study everything</a>}
          {subjects.length > 0 && (
            <ul className="plain subject-list">
              {subjects.map((s) => (
                <li key={s.id}><a className="btn subject-btn" href={href(`study?kind=subject&subject=${encodeURIComponent(s.id)}&activity=review`)}><strong>{s.name}</strong> <span className="muted small">{readyIn(s.id)} questions</span></a></li>
              ))}
            </ul>
          )}
          {soon.length > 0 && (
            <div>
              <h3>Coming up</h3>
              <ul className="plain upcoming">
                {soon.map((it) => (
                  <li key={`${it.kind}-${it.subjectId}-${it.unitId ?? ''}`} className="row spread gap">
                    <span>{it.label} <span className="muted small">· {formatDay(it.date, now)}</span></span>
                    <a className="btn small" href={href(studyLink(it))}>Study for it</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {due.length > 0 && <p className="small muted">{due.length} question{due.length === 1 ? ' is' : 's are'} ready for review. <a href={href('study?kind=due&activity=review')}>Review them</a></p>}
          {drafts.length > 0 && <p className="small muted">{drafts.length} question{drafts.length === 1 ? '' : 's'} waiting for a look in the <a href={href('library')}>Library</a>.</p>}
        </section>

        <section className="panel stack" aria-labelledby="upload-h">
          <h2 id="upload-h">Upload more study material</h2>
          <p className="small muted">Photos of pages, study guides, worksheets, slides or notes. More material means more questions, more cards and more packs.</p>
          <a className="btn primary big" href={href('import')}><Ico catalog={catalog} art="UI-ICON-NAV-IMPORT" ico="⇪" /> Upload study material</a>
        </section>
      </div>
    </div>
  );
}
