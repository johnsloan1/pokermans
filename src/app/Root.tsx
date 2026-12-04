import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppProvider } from './store';
import { App } from './App';
import { ArtPreviewProvider } from '../components/art';
import { browserApi, callJson, detectServer, ApiError, type PlayerInfo } from '../adapters/sync/api';
import { SyncEngine } from '../adapters/sync/sync';
import { AdminApp } from '../features/admin/AdminApp';
import { useRoute } from './router';

type Mode = { kind: 'checking' } | { kind: 'local' } | { kind: 'offline' } | { kind: 'signed-out' } | { kind: 'player'; player: PlayerInfo };

const api = browserApi();
export const playerDbName = (id: string) => `pokermans-p-${id}`;

/**
 * Decides how the app runs:
 * - on the real site (server present): sign in with first name + PIN, saves follow the player
 * - on static hosting or the plain dev server: one local game on this device, as before
 * - #/admin: the admin page
 */
export function Root() {
  const route = useRoute();
  const [mode, setMode] = useState<Mode>({ kind: 'checking' });

  const check = useCallback(async () => {
    setMode({ kind: 'checking' });
    const s = await detectServer(api);
    if (s.kind === 'server') setMode(s.player ? { kind: 'player', player: s.player } : { kind: 'signed-out' });
    else setMode({ kind: s.kind });
  }, []);
  useEffect(() => { check(); }, [check]);

  if (route.path[0] === 'admin') return <ArtPreviewProvider><AdminApp api={api} serverMode={mode.kind === 'checking' ? null : mode.kind !== 'local'} /></ArtPreviewProvider>;

  switch (mode.kind) {
    case 'checking': return <div className="loading" role="status">Loading PokerMans…</div>;
    case 'offline': return (
      <div className="signin-wrap"><div className="panel signin">
        <h1 className="signin-logo">Poker<span>Mans</span></h1>
        <p>Can't reach the PokerMans server. Check the internet connection, then try again.</p>
        <button className="btn primary big" onClick={check}>Try again</button>
      </div></div>
    );
    case 'signed-out': return <SignIn onSignedIn={(player) => setMode({ kind: 'player', player })} />;
    case 'local': return <AppProvider><ArtPreviewProvider><App /></ArtPreviewProvider></AppProvider>;
    case 'player': {
      const player = mode.player;
      return (
        <AppProvider key={player.id} dbName={playerDbName(player.id)} account={{
          player,
          makeEngine: (db, getCatalog) => new SyncEngine({ api, db, playerId: player.id, getCatalog }),
          onSignedOut: async () => {
            try { await callJson(api, 'POST', '/api/logout'); } catch { /* the cookie expires anyway */ }
            setMode({ kind: 'signed-out' });
          },
        }}>
          <ArtPreviewProvider><App /></ArtPreviewProvider>
        </AppProvider>
      );
    }
  }
}

function SignIn({ onSignedIn }: { onSignedIn: (p: PlayerInfo) => void }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await callJson<{ player: PlayerInfo }>(api, 'POST', '/api/login', { json: { name, pin } });
      onSignedIn(r.player);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
      setPin('');
    } finally { setBusy(false); }
  };

  return (
    <div className="signin-wrap">
      <form className="panel signin stack" onSubmit={submit}>
        <h1 className="signin-logo">Poker<span>Mans</span></h1>
        <p className="muted">Sign in to load your game. Your progress is saved online, so you can carry on from any phone or computer.</p>
        <div>
          <label htmlFor="si-name">First name</label>
          <input id="si-name" className="input" autoComplete="username" autoCapitalize="words" value={name} onChange={(e) => setName(e.target.value)} required maxLength={30} />
        </div>
        <div>
          <label htmlFor="si-pin">PIN</label>
          <input id="si-pin" className="input pin-input" type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]{4,8}" title="4 to 8 digits" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} required />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy || !name.trim() || pin.length < 4}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="small muted">New player, or forgot your PIN? Ask the person who runs PokerMans to set you up.</p>
      </form>
    </div>
  );
}
