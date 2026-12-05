import { describe, expect, it } from 'vitest';
import { client, testEnv } from './helpers/d1';
import { call, callJson } from '../src/adapters/sync/api';
import { AI_LIMITS, AI_MODEL } from '../worker/ai';
import type { Env } from '../worker/index';

/** A fake Anthropic API: records what was sent and answers like the Messages API. Nothing real is called. */
function fakeClaude(reply: { text?: string; readability?: string; note?: string; status?: number; stop?: string; usage?: { input_tokens: number; output_tokens: number } } = {}) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    sent.push({ url: req.url, headers: req.headers, body: await req.json() });
    if (reply.status && reply.status !== 200) return new Response(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'nope' } }), { status: reply.status, headers: { 'content-type': 'application/json' } });
    const out = JSON.stringify({ text: reply.text ?? 'Photosynthesis makes glucose from light.', readability: reply.readability ?? 'clear', note: reply.note ?? '' });
    return new Response(JSON.stringify({
      id: 'msg_test', type: 'message', role: 'assistant', model: AI_MODEL,
      content: [{ type: 'text', text: out }], stop_reason: reply.stop ?? 'end_turn', stop_sequence: null,
      usage: reply.usage ?? { input_tokens: 2000, output_tokens: 500 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fetch: f, sent };
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3, 4, 5]);

async function setup(over: Partial<Env> = {}) {
  const env = testEnv(over);
  const admin = client(env, '198.51.100.1');
  await callJson(admin, 'POST', '/api/admin/login', { json: { password: 'correct horse battery' } });
  await callJson(admin, 'POST', '/api/admin/players', { json: { name: 'Jack', pin: '1357' } });
  const player = client(env, '203.0.113.20');
  await callJson(player, 'POST', '/api/login', { json: { name: 'Jack', pin: '1357' } });
  return { env, admin, player };
}
const read = (c: ReturnType<typeof client>, body: Uint8Array = JPEG) => call(c, 'POST', '/api/ai/read-page', { body: body as BodyInit, headers: { 'content-type': 'image/jpeg' } });

describe('Claude photo reader (server)', () => {
  it('is off without an API key, and says so', async () => {
    const { player } = await setup();
    expect(await callJson(player, 'GET', '/api/ai/status')).toMatchObject({ available: false, reason: 'not_configured' });
    expect((await read(player)).status).toBe(503);
  });

  it('needs a signed-in player and the app header', async () => {
    const fake = fakeClaude();
    const { env } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    expect((await read(client(env))).status).toBe(401);
    expect(fake.sent).toHaveLength(0);
  });

  it('sends only the image (no player details) and returns the text', async () => {
    const fake = fakeClaude();
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    const res = await read(player);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: 'Photosynthesis makes glucose from light.', readability: 'clear', note: '' });
    expect(fake.sent).toHaveLength(1);
    const { body, headers } = fake.sent[0];
    expect(headers.get('authorization')).toBe('Bearer test-key'); // this SDK version sends the API key as a bearer token
    expect(body.model).toBe(AI_MODEL);
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('Jack');
    const content = (body.messages as { content: { type: string; source?: { media_type: string } }[] }[])[0].content;
    expect(content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg' } });
  });

  it('refuses things that are not images', async () => {
    const fake = fakeClaude();
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    expect((await read(player, new TextEncoder().encode('%PDF-1.7 hello'))).status).toBe(415);
    expect(fake.sent).toHaveLength(0);
  });

  it('records cost and stops at the monthly limit; admin sees spend and can change the limit', async () => {
    const fake = fakeClaude({ usage: { input_tokens: 2500, output_tokens: 1000 } }); // 2500×$4 + 1000×$20 per million = $0.03
    const { admin, player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    let info = await callJson<{ configured: boolean; capCents: number; spentCents: number }>(admin, 'GET', '/api/admin/ai');
    expect(info).toMatchObject({ configured: true, capCents: AI_LIMITS.defaultMonthlyCapCents, spentCents: 0 });
    await callJson(admin, 'POST', '/api/admin/ai', { json: { capCents: 5 } });
    expect((await read(player)).status).toBe(200);
    expect((await read(player)).status).toBe(200); // $0.06 now: over the 5¢ limit
    const blocked = await read(player);
    expect(blocked.status).toBe(429);
    expect(fake.sent).toHaveLength(2);
    expect(await callJson(player, 'GET', '/api/ai/status')).toMatchObject({ available: false, reason: 'cap_reached' });
    info = await callJson(admin, 'GET', '/api/admin/ai');
    expect(info.spentCents).toBe(6);
    await expect(callJson(admin, 'POST', '/api/admin/ai', { json: { capCents: -1 } })).rejects.toMatchObject({ status: 400 });
    await callJson(admin, 'POST', '/api/admin/ai', { json: { capCents: 0 } });
    expect((await read(player)).status).toBe(429);
  });

  it('limits pages per player per day', async () => {
    const fake = fakeClaude({ usage: { input_tokens: 10, output_tokens: 10 } });
    const { player } = await setup({ ANTHROPIC_API_KEY: 'test-key', AI_FETCH: fake.fetch });
    for (let i = 0; i < AI_LIMITS.pagesPerPlayerPerDay; i++) expect((await read(player)).status).toBe(200);
    const res = await read(player);
    expect(res.status).toBe(429);
    expect(await callJson(player, 'GET', '/api/ai/status')).toMatchObject({ reason: 'daily_limit' });
  });

  it('turns Anthropic errors and refusals into plain messages', async () => {
    const bad = await setup({ ANTHROPIC_API_KEY: 'bad', AI_FETCH: fakeClaude({ status: 401 }).fetch });
    const r1 = await read(bad.player);
    expect(r1.status).toBe(503);
    expect((await r1.json()).error).toMatch(/API key/);
    const refused = await setup({ ANTHROPIC_API_KEY: 'k', AI_FETCH: fakeClaude({ stop: 'refusal' }).fetch });
    expect((await read(refused.player)).status).toBe(422);
  });
});
