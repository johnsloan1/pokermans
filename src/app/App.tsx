import { GiftAlerts, turnOffAlertsHere } from '../components/GiftAlerts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { receiveMaterial, resumeWaiting } from '../features/welcome/firstUpload';
import { useApp } from './store';
import { useRoute, href } from './router';
import { Home } from '../features/home/Home';
import { Library, UnitPage } from '../features/library/Library';
import { ImportPage } from '../features/import/ImportPage';
import { SourcePage } from '../features/import/SourcePage';
import { ReviewDrafts } from '../features/import/ReviewDrafts';
import { StudySetup } from '../features/study/StudySetup';
import { SessionPage } from '../features/study/SessionPage';
import { ResultsPage } from '../features/study/ResultsPage';
import { Shop } from '../features/packs/Shop';
import { PackOpen } from '../features/packs/PackOpen';
import { Binder } from '../features/collection/Binder';
import { PokerDex } from '../features/pokerdex/PokerDex';
import { ProgressPage } from '../features/progress/ProgressPage';
import { Challenges } from '../features/challenges/Challenges';
import { SettingsPage } from '../features/settings/SettingsPage';
import { ContentPage } from '../features/settings/ContentPage';
import { CardGallery } from '../features/collection/CardGallery';
import { ArtStudio } from '../features/settings/ArtStudio';
import { FeedbackButton } from '../components/Feedback';
import { AchievementReveal } from '../components/AchievementReveal';
import { AssetImage, useAssetSrc } from '../components/art';
import { RpCoin } from '../components/ui';
import type { Catalog } from '../domain/catalog/types';
import { TrainingGround } from '../features/training/TrainingGround';

/** Approved logo art if installed, else the text wordmark. */
function Logo() {
  const { catalog } = useApp();
  return <AssetImage catalog={catalog} assetId="SHARED-LOGO" alt="PokerMans" className="logo-img" eager fallback={<>Poker<span>Mans</span></>} />;
}

/** Which environment background each area of the game sits in. */
const SCENES: Record<string, string> = {
  '': 'ENV-TRAINER-HQ',
  library: 'ENV-RESEARCH-LAB', source: 'ENV-RESEARCH-LAB', review: 'ENV-RESEARCH-LAB', import: 'ENV-RESEARCH-LAB', pokerdex: 'ENV-RESEARCH-LAB', content: 'ENV-RESEARCH-LAB',
  shop: 'ENV-CARD-EMPORIUM', pack: 'ENV-PACK-OPENING',
  binder: 'ENV-COLLECTION_ARCHIVE', gallery: 'ENV-COLLECTION_ARCHIVE',
  study: 'ENV-EXPEDITION_OUTDOOR', session: 'ENV-TRAINING-GROUNDS', results: 'ENV-TRAINING-GROUNDS', challenges: 'ENV-LEAGUE_ARENA', progress: 'ENV-TUTORING_ROOM',
};
const STUDY_AREAS = new Set(['study', 'session', 'results']);

/** Full-window background art behind the page, washed out so text stays readable. Nothing shows until the art is approved. */
function Scene({ catalog, area, plain }: { catalog: Catalog; area: string; plain: boolean }) {
  const src = useAssetSrc(catalog, plain && STUDY_AREAS.has(area) ? null : SCENES[area]);
  if (!src) return null;
  return <div className={`scene scene-${area || "home"}`} aria-hidden="true" style={{ backgroundImage: `url("${src.url}")` }} />;
}

const SYNC_LABEL: Record<string, string> = { idle: 'Saved online', saving: 'Saving…', saved: 'Saved online', offline: 'Offline: saved on this device', error: "Couldn't save online yet" };

/** Picks up study material the admin uploaded for this player (signed-in players only). */
function MaterialPickup() {
  const { db, account, settings, updateSettings, refresh, toast } = useApp();
  const signedIn = !!account;
  const deps = useRef({ db, settings, updateSettings, refresh, toast });
  deps.current = { db, settings, updateSettings, refresh, toast };
  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    const check = async () => {
      // Keep going while uploads keep arriving (one at a time).
      while (!stopped && await receiveMaterial({ ...deps.current, onRound: (_id, subject) => toast(`5 new ${subject} flash cards are ready. Tap Continue on Headquarters to play them.`) })) { /* next */ }
      // Files that stopped at Claude's limit carry on once it's available again.
      while (!stopped && await resumeWaiting(deps.current)) { /* next */ }
    };
    void check();
    const onVis = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVis);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void check(); }, 5 * 60_000);
    return () => { stopped = true; document.removeEventListener('visibilitychange', onVis); clearInterval(timer); };
  }, [signedIn, toast]);
  return null;
}

/** Who is signed in, online-save status, and sign-out. */
function AccountBox() {
  const { account, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  if (!account) return null;
  const out = async (force = false) => {
    setBusy(true);
    const r = await account.signOut(force);
    setBusy(false);
    if (r.ok) await turnOffAlertsHere();
    if (!r.ok) setAsk(r.message ?? 'Your latest progress is not saved online yet.');
  };
  return (
    <div className="account-box">
      <div><strong>{account.player.name}</strong></div>
      <div className={`small sync-${account.status}`} title={account.error ?? undefined}>
        <span aria-hidden="true">{account.status === 'saving' ? '⟳' : account.status === 'offline' || account.status === 'error' ? '⚠' : '✓'}</span> {SYNC_LABEL[account.status]}
        {(account.status === 'offline' || account.status === 'error') && <button className="link-btn" onClick={() => account.syncNow().catch((e) => toast((e as Error).message))}>Retry</button>}
      </div>
      <button className="btn ghost small" disabled={busy} onClick={() => out(false)}>{busy ? 'Saving…' : 'Sign out'}</button>
      <FeedbackButton />
      <GiftAlerts />
      {ask && (
        <div className="panel panel-tight" role="alertdialog" aria-label="Sign out anyway?">
          <p className="small">{ask} If you sign out now, progress since the last online save is lost.</p>
          <div className="row gap-sm"><button className="btn small" onClick={() => setAsk(null)}>Stay signed in</button><button className="btn danger small" onClick={() => { setAsk(null); out(true); }}>Sign out anyway</button></div>
        </div>
      )}
    </div>
  );
}

/** Nav icon art if approved, else the text symbol. */
function NavIcon({ catalog, art, ico }: { catalog: Catalog; art?: string; ico: string }) {
  return <AssetImage catalog={catalog} assetId={art} alt="" className="nav-img" eager fallback={ico} />;
}

const NAV: { to: string; label: string; ico: string; art?: string; prominent?: boolean; match: string[] }[] = [
  { to: '', label: 'Headquarters', ico: '⌂', art: 'UI-ICON-NAV-HOME', match: [''] },
  { to: 'import', label: 'Scan / Import', ico: '⇪', art: 'UI-ICON-NAV-IMPORT', prominent: true, match: ['import'] },
  { to: 'study', label: 'Study', ico: '✎', art: 'UI-ICON-NAV-STUDY', prominent: true, match: ['study', 'session', 'results'] },
  { to: 'training', label: 'Training Ground', ico: '◎', art: 'UI-ICON-NAV-TRAINING', match: ['training'] },
  { to: 'library', label: 'Library / Lab', ico: '▤', art: 'UI-ICON-NAV-LIBRARY', match: ['library', 'source', 'review'] },
  { to: 'shop', label: 'Packs & Shop', ico: '◈', art: 'UI-ICON-NAV-SHOP', match: ['shop', 'pack'] },
  { to: 'binder', label: 'Binder', ico: '❏', art: 'UI-ICON-NAV-COLLECTION', match: ['binder', 'gallery'] },
  { to: 'pokerdex', label: 'PokerDex', ico: '◉', art: 'UI-ICON-NAV-POKERDEX', match: ['pokerdex'] },
  { to: 'progress', label: 'Progress', ico: '↗', art: 'UI-ICON-NAV-PROGRESS', match: ['progress'] },
  { to: 'challenges', label: 'Challenges', ico: '⚑', art: 'UI-ICON-NAV-CHALLENGES', match: ['challenges'] },
  { to: 'settings', label: 'Settings', ico: '⚙', art: 'UI-ICON-NAV-SETTINGS', match: ['settings', 'content'] },
];
const MOBILE_MAIN = ['', 'study', 'import', 'binder'];

export function App() {
  const route = useRoute();
  const { balance, settings, currency, catalog } = useApp();
  const [menu, setMenu] = useState(false);
  const top = route.path[0] ?? '';
  const isCurrent = (m: string[]) => m.includes(top);

  let page: ReactNode;
  const [, a, b] = route.path;
  switch (top) {
    case '': page = <Home />; break;
    case 'library': page = a === 'unit' && b ? <UnitPage unitId={b} /> : <Library />; break;
    case 'import': page = <ImportPage query={route.query} />; break;
    case 'source': page = <SourcePage sourceId={a} pageId={route.query.get('page') ?? undefined} highlight={route.query.get('hl') ?? undefined} build={route.query.get('build') === '1'} />; break;
    case 'review': page = <ReviewDrafts unitId={a} />; break;
    case 'study': page = <StudySetup query={route.query} />; break;
    case 'session': page = <SessionPage sessionId={a} />; break;
    case 'results': page = <ResultsPage sessionId={a} />; break;
    case 'shop': page = <Shop />; break;
    case 'pack': page = <PackOpen packId={a} />; break;
    case 'binder': page = <Binder />; break;
    case 'gallery': page = <CardGallery />; break;
    case 'pokerdex': page = <PokerDex creatureId={a} />; break;
    case 'progress': page = <ProgressPage />; break;
    case 'challenges': page = <Challenges />; break;
    case 'training': page = <TrainingGround route={route} />; break;
    case 'settings': page = <SettingsPage />; break;
    case 'content': page = <ContentPage />; break;
    case 'art': page = <ArtStudio />; break;
    default: page = <div className="panel"><h1>Not found</h1><a href={href('')}>Back to Headquarters</a></div>;
  }

  return (
    <div className={`shell ${settings.plainStudy ? 'plain-study' : ''}`}>
      <Scene catalog={catalog} area={top} plain={settings.plainStudy} />
      <MaterialPickup />
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <nav className="sidebar" aria-label="Main">
        <a className="logo" href={href('')}><Logo /></a>
        <p className="tagline">Your adventure. Your pace.</p>
        <ul className="nav">
          {NAV.map((n) => (
            <li key={n.to}><a href={href(n.to)} className={n.prominent ? 'prominent' : ''} aria-current={isCurrent(n.match) ? 'page' : undefined}><span className="nav-ico" aria-hidden="true"><NavIcon catalog={catalog} art={n.art} ico={n.ico} /></span>{n.label}</a></li>
          ))}
        </ul>
        {!settings.hideRewards && <div className="balance-pill" aria-live="polite"><RpCoin /><strong>{balance.balance}</strong> {currency.short} to spend<br /><span className="small">{balance.totalEarned} earned in total</span></div>}
        {settings.demoMode && <p className="small" style={{ margin: '12px 6px' }}><span className="chip demo">DEMO cards</span></p>}
        <AccountBox />
      </nav>
      <header className="topbar">
        <a className="logo" href={href('')}><Logo /></a>
        {!settings.hideRewards && <span className="small"><RpCoin />{balance.balance} {currency.short}</span>}
      </header>
      <main id="main" tabIndex={-1}>{page}</main>
      <AchievementReveal paused={top === 'session' || top === 'welcome'} />
      <nav className="mobile-tabs" aria-label="Main (mobile)">
        {NAV.filter((n) => MOBILE_MAIN.includes(n.to)).map((n) => (
          <a key={n.to} href={href(n.to)} aria-current={isCurrent(n.match) ? 'page' : undefined}><span className="tab-ico" aria-hidden="true"><NavIcon catalog={catalog} art={n.art} ico={n.ico} /></span>{n.label.split(' ')[0]}</a>
        ))}
        <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="overflow-menu"><span className="tab-ico" aria-hidden="true">☰</span>More</button>
      </nav>
      {menu && (
        <div id="overflow-menu" className="overflow-menu" role="menu">
          {NAV.filter((n) => !MOBILE_MAIN.includes(n.to)).map((n) => <a key={n.to} role="menuitem" href={href(n.to)} onClick={() => setMenu(false)}><span className="nav-ico" aria-hidden="true"><NavIcon catalog={catalog} art={n.art} ico={n.ico} /></span> {n.label}</a>)}
          <AccountBox />
        </div>
      )}
    </div>
  );
}
