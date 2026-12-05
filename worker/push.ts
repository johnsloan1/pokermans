/**
 * Web Push (RFC 8030) with VAPID (RFC 8292), sent with no payload: the alert says
 * only "something's waiting" and the device shows a fixed message, so nothing about
 * the player or their study material leaves the server. No payload also means no
 * message encryption is needed.
 *
 * The VAPID key is one secret, VAPID_KEY: a P-256 private key as JWK JSON (with
 * x, y and d). The public half is derived from it and handed to the browser.
 */

/** Push services browsers use. Subscriptions anywhere else are refused (no open relay). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];

export function isPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((re) => re.test(u.hostname)) && endpoint.length <= 1000;
  } catch { return false; }
}

const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

interface VapidJwk { kty: 'EC'; crv: 'P-256'; x: string; y: string; d: string }

export function parseVapidKey(secret: string | undefined): VapidJwk | null {
  if (!secret) return null;
  try {
    const k = JSON.parse(secret) as VapidJwk;
    return k.kty === 'EC' && k.crv === 'P-256' && k.x && k.y && k.d ? k : null;
  } catch { return null; }
}

/** The application server key the browser subscribes with: 0x04 || x || y, base64url. */
export function vapidPublicKey(k: VapidJwk): string {
  const x = fromB64url(k.x), y = fromB64url(k.y);
  const out = new Uint8Array(65);
  out[0] = 4; out.set(x, 1); out.set(y, 33);
  return b64url(out);
}

async function vapidJwt(k: VapidJwk, audience: string, subject: string, now = Date.now()): Promise<string> {
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: k.x, y: k.y, d: k.d, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto ECDSA signatures are already r||s, which is what JWS ES256 wants.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`)));
  return `${header}.${claims}.${b64url(sig)}`;
}

export type PushResult = 'ok' | 'gone' | 'failed';

/** Send one empty push. 'gone' means the subscription is dead and should be deleted. */
export async function sendPush(k: VapidJwk, endpoint: string, subject: string, doFetch: typeof fetch = fetch): Promise<PushResult> {
  if (!isPushEndpoint(endpoint)) return 'gone';
  const jwt = await vapidJwt(k, new URL(endpoint).origin, subject);
  try {
    const r = await doFetch(endpoint, { method: 'POST', headers: { Authorization: `vapid t=${jwt}, k=${vapidPublicKey(k)}`, TTL: String(3 * 24 * 3600), Urgency: 'normal', 'Content-Length': '0' } });
    if (r.status === 404 || r.status === 410) return 'gone';
    return r.ok ? 'ok' : 'failed';
  } catch { return 'failed'; }
}
