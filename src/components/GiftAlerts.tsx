import { useEffect, useState } from 'react';
import { useApp } from '../app/store';
import { browserApi, callJson } from '../adapters/sync/api';

/**
 * "Gift alerts": lets this phone or computer show a notification when a gift is
 * waiting. Alerts carry no content (the message is fixed on the device), and they're
 * only ever about gifts: never reminders to study.
 */
type State = 'loading' | 'unsupported' | 'ios-install' | 'off-server' | 'blocked' | 'off' | 'on';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Stop alerts on this device (used at sign-out, so the next player doesn't get them). */
export async function turnOffAlertsHere(): Promise<void> {
  if (!supported()) return;
  try { await (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.unsubscribe(); } catch { /* nothing to do */ }
}

export function GiftAlerts() {
  const { account, toast } = useApp();
  const [state, setState] = useState<State>('loading');
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!account) return;
    let live = true;
    (async () => {
      if (!supported()) { setState(isIos() && !isInstalled() ? 'ios-install' : 'unsupported'); return; }
      let k: string | null = null;
      try { k = (await callJson<{ key: string | null }>(browserApi(), 'GET', '/api/push/key')).key; } catch { /* offline */ }
      if (!live) return;
      setKey(k);
      if (!k) { setState('off-server'); return; }
      if (Notification.permission === 'denied') { setState('blocked'); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (live) setState(sub && Notification.permission === 'granted' ? 'on' : 'off');
    })();
    return () => { live = false; };
  }, [account]);

  if (!account || state === 'loading' || state === 'unsupported' || state === 'off-server') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== 'granted') { setState(Notification.permission === 'denied' ? 'blocked' : 'off'); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key!) }));
      await callJson(browserApi(), 'POST', '/api/push/subscribe', { json: sub.toJSON() });
      setState('on');
      toast('Gift alerts are on for this device.');
    } catch (e) { toast(`Couldn’t turn on gift alerts: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await callJson(browserApi(), 'POST', '/api/push/unsubscribe', { json: { endpoint: sub.endpoint } }).catch(() => undefined);
        await sub.unsubscribe();
      }
      setState('off');
    } finally { setBusy(false); }
  };

  if (state === 'ios-install') return <p className="small muted gift-alerts">🎁 For gift alerts on iPhone: tap Share, then <strong>Add to Home Screen</strong>, and open PokerMans from there.</p>;
  if (state === 'blocked') return <p className="small muted gift-alerts">🎁 Gift alerts are blocked for this site. Allow notifications in your browser settings to turn them on.</p>;
  return state === 'on'
    ? <button className="btn ghost small gift-alerts" disabled={busy} onClick={turnOff} title="Stop gift alerts on this device">🔔 Gift alerts on</button>
    : <button className="btn small gift-alerts" disabled={busy} onClick={turnOn}>🔕 Turn on gift alerts</button>;
}
