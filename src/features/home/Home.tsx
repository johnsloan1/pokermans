import { ACTIVITY_LABEL } from '../../domain/study/types';
import { useApp, useData } from '../../app/store';
import { href } from '../../app/router';
import { loadStudy, loadPacks, activeSessions } from '../../adapters/storage/queries';
import { HostLine, linesFor, Portrait } from '../../components/Host';
import { isDue } from '../../domain/study/scheduler';
import { upcoming, formatDay, studyLink } from '../../domain/study/exams';
import { AssetImage } from '../../components/art';
import type { Catalog } from '../../domain/catalog/types';

/** Button icon: the nav art if approved, else the text symbol. */
function Ico({ catalog, art, ico }: { catalog: Catalog; art: string; ico: string }) {
  return <AssetImage catalog={catalog} assetId={art} alt="" className="btn-ico" eager fallback={<span aria-hidden="true">{ico}</span>} />;
}

export function Home() {
  const { settings, updateSettings, balance, currency, catalog } = useApp();
  const data = useData(async (db) => ({ study: await loadStudy(db), packs: await loadPacks(db), active: await activeSessions(db) }));
  if (!data) return null;
  const { study, packs, active } = data;
  const now = new Date();
  const own = study.questions.filter((q) => q.origin.kind !== 'demo' && q.status !== 'archived');
  const approved = study.questions.filter((q) => q.status === 'approved');
  const due = approved.filter((q) => isDue(study.states.get(q.id), now));
  const missed = approved.filter((q) => study.states.get(q.id)?.cycleOutcome === 'miss');
  const drafts = study.questions.filter((q) => q.status === 'draft' || q.status === 'flagged');
  const unopened = packs.filter((p) => p.status !== 'opened');
  const today = now.toISOString().slice(0, 10);
  const showSuggest = (due.length > 0 || missed.length > 0) && settings.suggestionsDismissedOn !== today;

  return (
    <div>
      <h1>Headquarters</h1>
      <HostLine humanId="HUMAN-ASH" screen={own.length ? 'home' : 'home_empty'} />

      {!settings.introDismissed && settings.hostChatter && (
        <section className="panel" aria-labelledby="intro-h">
          <div className="row spread"><h2 id="intro-h">Optional quick intro</h2><button className="btn ghost" onClick={() => updateSettings({ introDismissed: true })}>Dismiss</button></div>
          <div className="row gap-lg" style={{ alignItems: 'flex-start' }}>
            <Portrait humanId="HUMAN-ASH" size={56} />
            <div style={{ flex: 1 }}>{linesFor('HUMAN-ASH', 'onboarding').map((l, i) => <p key={i}>{l}</p>)}</div>
          </div>
        </section>
      )}

      <div className="grid-2">
        <section className="panel stack">
          <h2>Study something</h2>
          <a className="btn primary big" href={href('import')}><Ico catalog={catalog} art="UI-ICON-NAV-IMPORT" ico="⇪" /> Scan or import pages</a>
          <a className="btn big" href={href('study')}><Ico catalog={catalog} art="UI-ICON-NAV-STUDY" ico="✎" /> Choose what to study</a>
          {(() => {
            const soon = upcoming(study.subjects, study.units, now).slice(0, 3);
            return soon.length > 0 && (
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
            );
          })()}
          {active.length > 0 && (
            <div>
              <h3>Continue where you left off</h3>
              <ul className="plain">
                {active.slice(0, 3).map((s) => (
                  <li key={s.id}><a href={href(`session/${s.id}`)}>{ACTIVITY_LABEL[s.activity] ?? s.activity} · {s.cursor} done{s.length ? ` of ${s.questionIds.length}` : ''}</a> <span className="muted small">started {new Date(s.startedAt).toLocaleString()}</span></li>
                ))}
              </ul>
            </div>
          )}
          {drafts.length > 0 && <p className="notice info">{drafts.length} generated draft question(s) waiting for your review in the <a href={href('library')}>Library</a>.</p>}
          <p className="muted small">{approved.length} approved question(s) in your library{study.questions.some((q) => q.origin.kind === 'demo') ? ', including clearly labelled demo samples' : ''}.</p>
        </section>

        <section className="panel stack">
          <h2>Collection</h2>
          {!settings.hideRewards && <p><span className="stat">{balance.balance}</span> <span className="stat-label">{currency.label} to spend · {balance.totalEarned} earned in total</span></p>}
          {unopened.length > 0 ? <a className="btn" href={href(`pack/${unopened[0].id}`)}><Ico catalog={catalog} art="UI-ICON-NAV-SHOP" ico="◈" /> Open a pack ({unopened.length} unopened)</a> : <a className="btn" href={href('shop')}><Ico catalog={catalog} art="UI-ICON-NAV-SHOP" ico="◈" /> Visit the shop</a>}
          <a className="btn" href={href('binder')}><Ico catalog={catalog} art="UI-ICON-NAV-COLLECTION" ico="❏" /> Binder</a>
          <a className="btn" href={href('pokerdex')}><Ico catalog={catalog} art="UI-ICON-NAV-POKERDEX" ico="◉" /> PokerDex</a>
        </section>
      </div>

      {showSuggest && (
        <section className="panel" aria-labelledby="sug-h">
          <div className="row spread"><h2 id="sug-h">Optional suggestion</h2><button className="btn ghost" onClick={() => updateSettings({ suggestionsDismissedOn: today })}>Not today</button></div>
          <p>{due.length > 0 && <>{due.length} question(s) are ready for review. </>}{missed.length > 0 && <>{missed.length} missed question(s) could use another look. </>}Totally optional.</p>
          <div className="row gap">
            {due.length > 0 && <a className="btn" href={href('study?kind=due&activity=review')}>Review due items</a>}
            {missed.length > 0 && <a className="btn" href={href('study?kind=missed&activity=review')}>Retry missed</a>}
          </div>
        </section>
      )}
    </div>
  );
}
