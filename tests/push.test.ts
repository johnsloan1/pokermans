import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { callJson } from '../src/adapters/sync/api';
import { isPushEndpoint, parseVapidKey, sendPush, vapidPublicKey } from '../worker/push';
import { notifyDueGifts } from '../worker/index';

async function newVapid(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const j = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d });
}
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const SUB = (n = 1) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });

/** A push service stand-in that records requests; 'gone' endpoints answer 410. */
function fakePush(gone = new Set<string>()) {
  const calls: { url: string; auth: string; ttl: string }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const h = new Headers(init.headers);
    calls.push({ url, auth: h.get('authorization') ?? '', ttl: h.get('ttl') ?? '' });
    return new Response(null, { status: gone.has(url) ? 410 : 201 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

async function setup(vapid?: string) {
  const push = fakePush();
  const env = testEnv({ VAPID_KEY: vapid ?? (await newVapid()), PUSH_FETCH: push.f });
  const admin = client(env, '198.51.100.1');
  await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
  const { player } = await callJson<{ player: { id: string } }>(admin, 'POST', '/api/admin/players', { json: { name: 'Maya', pin: '2468' } });
  const me = client(env);
  await callJson(me, 'POST', '/api/login', { json: { name: 'Maya', pin: '2468' } });
  return { env, admin, me, playerId: player.id, push };
}

describe('gift alerts (Web Push) and scheduled gifts', () => {
  it('only accepts real push-service endpoints', () => {
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushEndpoint('https://web.push.apple.com/QAbc')).toBe(true);
    expect(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isPushEndpoint('https://evil.example.com/fcm.googleapis.com')).toBe(false);
    expect(isPushEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(isPushEndpoint('https://fcm.googleapis.com:8443/x')).toBe(false);
  });

  it('signs a valid VAPID token with no payload', async () => {
    const k = parseVapidKey(await newVapid())!;
    const { f, calls } = fakePush();
    expect(await sendPush(k, SUB().endpoint, 'https://flashcards.test', f)).toBe('ok');
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(calls[0].auth)!;
    expect(m[2]).toBe(vapidPublicKey(k));
    const [h, c, sig] = m[1].split('.');
    const claims = JSON.parse(new TextDecoder().decode(b64(c)));
    expect(claims).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://flashcards.test' });
    const pub = await crypto.subtle.importKey('raw', b64(m[2]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64(sig), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
    expect(Number(calls[0].ttl)).toBeGreaterThan(0);
  });

  it('a player turns alerts on; an immediate gift alerts their device once', async () => {
    const { admin, me, playerId, push } = await setup();
    expect((await callJson<{ key: string | null }>(me, 'GET', '/api/push/key')).key).toMatch(/^[A-Za-z0-9_-]{87}$/);
    await expect(callJson(me, 'POST', '/api/push/subscribe', { json: { endpoint: 'https://evil.example.com/x', keys: SUB().keys } })).rejects.toMatchObject({ status: 400 });
    await callJson(me, 'POST', '/api/push/subscribe', { json: SUB() });
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 10 } });
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 5 } });
    expect(push.calls.map((c) => c.url)).toEqual([SUB().endpoint, SUB().endpoint]); // one per gift sent now
    const players = await callJson<{ players: { alertDevices: number }[] }>(admin, 'GET', '/api/admin/players');
    expect(players.players[0].alertDevices).toBe(1);
  });

  it('a scheduled gift stays hidden until its time, then the cron alerts once', async () => {
    const { env, admin, me, playerId, push } = await setup();
    await callJson(me, 'POST', '/api/push/subscribe', { json: SUB() });
    const soon = new Date(Date.now() + 60_000).toISOString();
    const r = await callJson<{ availableAt: string | null }>(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 20, sendAt: soon } });
    expect(r.availableAt).toBe(soon);
    expect(push.calls).toHaveLength(0);
    expect((await callJson<{ grants: unknown[] }>(me, 'GET', '/api/grants')).grants).toHaveLength(0);
    expect(await notifyDueGifts(env)).toMatchObject({ players: 0 });
    // Time passes: move the gift into the past.
    await env.DB.prepare('UPDATE grants SET available_at = ?').bind(new Date(Date.now() - 1000).toISOString()).run();
    expect((await callJson<{ grants: unknown[] }>(me, 'GET', '/api/grants')).grants).toHaveLength(1);
    expect(await notifyDueGifts(env)).toEqual({ players: 1, sent: 1 });
    expect(await notifyDueGifts(env)).toEqual({ players: 0, sent: 0 }); // not twice
    const g = await callJson<{ grants: { notifiedAt: string | null }[] }>(admin, 'GET', `/api/admin/players/${playerId}/grants`);
    expect(g.grants[0].notifiedAt).toBeTruthy();
    await expect(callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 1, sendAt: 'tomorrow-ish' } })).rejects.toMatchObject({ status: 400 });
    await expect(callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 1, sendAt: new Date(Date.now() + 400 * 86_400_000).toISOString() } })).rejects.toMatchObject({ status: 400 });
  });

  it('dead subscriptions are dropped; turning off and deleting the player remove them', async () => {
    const { env, admin, me, playerId } = await setup();
    const gone = fakePush(new Set([SUB(1).endpoint]));
    env.PUSH_FETCH = gone.f;
    await callJson(me, 'POST', '/api/push/subscribe', { json: SUB(1) });
    await callJson(me, 'POST', '/api/push/subscribe', { json: SUB(2) });
    await callJson(admin, 'POST', `/api/admin/players/${playerId}/grants`, { json: { kind: 'rp', amount: 1 } });
    const count = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first<{ n: number }>())!.n;
    expect(await count()).toBe(1);
    await callJson(me, 'POST', '/api/push/unsubscribe', { json: { endpoint: SUB(2).endpoint } });
    expect(await count()).toBe(0);
    await callJson(me, 'POST', '/api/push/subscribe', { json: SUB(3) });
    await callJson(admin, 'DELETE', `/api/admin/players/${playerId}`);
    expect(await count()).toBe(0);
  });

  it('without a VAPID key alerts are simply off', async () => {
    const env = testEnv();
    const admin = client(env, '198.51.100.1');
    await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
    const { player } = await callJson<{ player: { id: string } }>(admin, 'POST', '/api/admin/players', { json: { name: 'Maya', pin: '2468' } });
    const me = client(env);
    await callJson(me, 'POST', '/api/login', { json: { name: 'Maya', pin: '2468' } });
    expect((await callJson<{ key: string | null }>(me, 'GET', '/api/push/key')).key).toBeNull();
    await expect(callJson(me, 'POST', '/api/push/subscribe', { json: SUB() })).rejects.toMatchObject({ status: 503 });
    await callJson(admin, 'POST', `/api/admin/players/${player.id}/grants`, { json: { kind: 'rp', amount: 3 } });
    expect((await callJson<{ grants: unknown[] }>(me, 'GET', '/api/grants')).grants).toHaveLength(1);
  });
});
