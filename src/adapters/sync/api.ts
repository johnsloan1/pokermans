/** Thin client for the PokerMans server API (same origin, cookie sessions). */

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message); }
}

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface Api {
  base: string;
  fetch: Fetcher;
}

export function browserApi(): Api {
  return { base: '', fetch: (i, init) => fetch(i, { credentials: 'same-origin', ...init }) };
}

export async function call(api: Api, method: string, path: string, opts: { json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}): Promise<Response> {
  const headers: Record<string, string> = { 'x-pokermans': '1', ...(opts.headers ?? {}) };
  let body = opts.body;
  if (opts.json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(opts.json); }
  let res: Response;
  try {
    res = await api.fetch(api.base + path, { method, headers, body });
  } catch {
    throw new ApiError(0, "Can't reach the PokerMans server. Check the internet connection.");
  }
  return res;
}

export async function callJson<T>(api: Api, method: string, path: string, opts: { json?: unknown } = {}): Promise<T> {
  const res = await call(api, method, path, opts);
  let data: unknown = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string })?.error ?? `Server error (${res.status}).`, data);
  return data as T;
}

export interface PlayerInfo { id: string; name: string }

/**
 * Is there a PokerMans server behind this site?
 * - 'server': yes (signed in or not)
 * - 'local': no API here (static hosting or the plain dev server): play saves on this device only
 * - 'offline': there should be one but it cannot be reached
 */
export async function detectServer(api: Api): Promise<{ kind: 'server'; player: PlayerInfo | null } | { kind: 'local' } | { kind: 'offline' }> {
  let res: Response;
  try { res = await api.fetch(api.base + '/api/me', { headers: { 'x-pokermans': '1' } }); } catch { return { kind: 'offline' }; }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) return { kind: 'local' };
  try {
    const data = (await res.json()) as { server?: boolean; player?: PlayerInfo | null };
    if (data.server) return { kind: 'server', player: data.player ?? null };
  } catch { /* fallthrough */ }
  return res.status >= 500 ? { kind: 'offline' } : { kind: 'local' };
}

// ---------- gzip helpers ----------
export async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function gunzip(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}
export function b64urlJson(v: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(v));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A message to the person who runs PokerMans (feedback, or a report Claude couldn't fix). Needs a signed-in player. */
export async function sendToOwner(api: Api, kind: 'feedback' | 'report', message: string, context?: unknown): Promise<void> {
  await callJson<{ id: string }>(api, 'POST', '/api/inbox', { json: { kind, message, context } });
}
