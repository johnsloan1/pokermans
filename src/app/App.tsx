import { useState, type ReactNode } from 'react';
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
import { AssetImage } from '../components/art';

/** Approved logo art if installed, else the text wordmark. */
function Logo() {
  const { catalog } = useApp();
  return <AssetImage catalog={catalog} assetId="SHARED-LOGO" alt="PokerMans" className="logo-img" eager fallback={<>Poker<span>Mans</span></>} />;
}

const NAV: { to: string; label: string; ico: string; prominent?: boolean; match: string[] }[] = [
  { to: '', label: 'Headquarters', ico: '⌂', match: [''] },
  { to: 'import', label: 'Scan / Import', ico: '⇪', prominent: true, match: ['import'] },
  { to: 'study', label: 'Study', ico: '✎', prominent: true, match: ['study', 'session', 'results'] },
  { to: 'library', label: 'Library / Lab', ico: '▤', match: ['library', 'source', 'review'] },
  { to: 'shop', label: 'Packs & Shop', ico: '◈', match: ['shop', 'pack'] },
  { to: 'binder', label: 'Binder', ico: '❏', match: ['binder', 'gallery'] },
  { to: 'pokerdex', label: 'PokerDex', ico: '◉', match: ['pokerdex'] },
  { to: 'progress', label: 'Progress', ico: '↗', match: ['progress'] },
  { to: 'challenges', label: 'Challenges', ico: '⚑', match: ['challenges'] },
  { to: 'settings', label: 'Settings', ico: '⚙', match: ['settings', 'content'] },
];
const MOBILE_MAIN = ['', 'study', 'import', 'binder'];

export function App() {
  const route = useRoute();
  const { balance, settings, currency } = useApp();
  const [menu, setMenu] = useState(false);
  const top = route.path[0] ?? '';
  const isCurrent = (m: string[]) => m.includes(top);

  let page: ReactNode;
  const [, a, b] = route.path;
  switch (top) {
    case '': page = <Home />; break;
    case 'library': page = a === 'unit' && b ? <UnitPage unitId={b} /> : <Library />; break;
    case 'import': page = <ImportPage query={route.query} />; break;
    case 'source': page = <SourcePage sourceId={a} pageId={route.query.get('page') ?? undefined} highlight={route.query.get('hl') ?? undefined} />; break;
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
    case 'settings': page = <SettingsPage />; break;
    case 'content': page = <ContentPage />; break;
    case 'art': page = <ArtStudio />; break;
    default: page = <div className="panel"><h1>Not found</h1><a href={href('')}>Back to Headquarters</a></div>;
  }

  return (
    <div className={`shell ${settings.plainStudy ? 'plain-study' : ''}`}>
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <nav className="sidebar" aria-label="Main">
        <a className="logo" href={href('')}><Logo /></a>
        <p className="tagline">Your adventure. Your pace.</p>
        <ul className="nav">
          {NAV.map((n) => (
            <li key={n.to}><a href={href(n.to)} className={n.prominent ? 'prominent' : ''} aria-current={isCurrent(n.match) ? 'page' : undefined}><span className="nav-ico" aria-hidden="true">{n.ico}</span>{n.label}</a></li>
          ))}
        </ul>
        {!settings.hideRewards && <div className="balance-pill" aria-live="polite"><strong>{balance.balance}</strong> {currency.short} to spend<br /><span className="small">{balance.totalEarned} earned in total</span></div>}
        {settings.demoMode && <p className="small" style={{ margin: '12px 6px' }}><span className="chip demo">DEMO cards</span></p>}
      </nav>
      <header className="topbar">
        <a className="logo" href={href('')}><Logo /></a>
        {!settings.hideRewards && <span className="small">{balance.balance} {currency.short}</span>}
      </header>
      <main id="main" tabIndex={-1}>{page}</main>
      <nav className="mobile-tabs" aria-label="Main (mobile)">
        {NAV.filter((n) => MOBILE_MAIN.includes(n.to)).map((n) => (
          <a key={n.to} href={href(n.to)} aria-current={isCurrent(n.match) ? 'page' : undefined}><span className="tab-ico" aria-hidden="true">{n.ico}</span>{n.label.split(' ')[0]}</a>
        ))}
        <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="overflow-menu"><span className="tab-ico" aria-hidden="true">☰</span>More</button>
      </nav>
      {menu && (
        <div id="overflow-menu" className="overflow-menu" role="menu" onClick={() => setMenu(false)}>
          {NAV.filter((n) => !MOBILE_MAIN.includes(n.to)).map((n) => <a key={n.to} role="menuitem" href={href(n.to)}>{n.ico} {n.label}</a>)}
        </div>
      )}
    </div>
  );
}
