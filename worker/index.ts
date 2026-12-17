import { isPushEndpoint, parseVapidKey, sendPush, vapidPublicKey } from './push';
import { countQuestions, parseQuestionSet, SET_FILE_TYPE, SET_LIMITS } from '../src/domain/study/questionSet';
import { cleanPrices } from '../src/domain/economy/prices';
import { AI_LIMITS, AI_MODEL, AiError, MORE_LIMITS, moreQuestions, parseMoreRequest, availability, capCents, monthUsage, fixQuestion, parseFixRequest, parseWriterRequest, parseReviewRequest, parseKeyRequest, reviewQuestions, matchKey, findSections, REVIEW_LIMITS, readPage, setCapCents, writeQuestions } from './ai';
/**
 * PokerMans server (Cloudflare Worker + D1).
 *
 * Serves the built site from static assets and a small JSON API under /api:
 * - players sign in with first name + PIN, and their game save is kept per player
 * - one admin signs in with a password (Worker secret ADMIN_PASSWORD)
 *
 * Secrets (never in the repo): ADMIN_PASSWORD, PIN_PEPPER.
 * The server never logs request bodies, save contents or PINs.
 */

// ---------- minimal platform types (avoid a types dependency) ----------
export interface D1Result<T = Record<string, unknown>> { results: T[]; meta?: { changes?: number } }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}
export interface Env {
  DB: D1Database;
  ASSETS?: { fetch(req: Request): Promise<Response> };
  ADMIN_PASSWORD?: string;
  PIN_PEPPER?: string;
  /** Set to "1" only in local tests/dev to allow http cookies. */
  INSECURE_COOKIES?: string;
  /** Anthropic API key for reading photos with Claude. Optional: without it the feature is off. */
  ANTHROPIC_API_KEY?: string;
  /** Tests only: replaces the network call to Anthropic. */
  AI_FETCH?: typeof fetch;
  /** Web Push key (P-256 JWK JSON). Optional: without it gift alerts are off. */
  VAPID_KEY?: string;
  /** Tests only: replaces the network call to push services. */
  PUSH_FETCH?: typeof fetch;
}

/** Who push services can contact about this sender (VAPID "sub"). */
const PUSH_SUBJECT = 'https://flashcards.pondsworth.com';

// ---------- limits ----------
export const LIMITS = {
  inboxPerPlayerPerDay: 20,
  inboxMessageChars: 2000,
  inboxContextChars: 6000,
  chunkBytes: 1_000_000,
  saveBytes: 25_000_000,
  fileBytes: 30_000_000,
  playerSessionDays: 180,
  adminSessionHours: 12,
  pinFailuresBeforeLock: 5,
  pinLockMinutes: 15,
  ipFailuresPerWindow: 30,
  adminFailuresPerWindow: 8,
  failureWindowMinutes: 15,
  maxGrantRp: 10_000,
  maxGrantPacks: 20,
  maxGrantCards: 10,
  maxGrantScheduleDays: 366,
  pushSubsPerPlayer: 5,
  summaryChars: 6000,
  materialFilesPerDrop: 20,
  materialSubjectChars: 80,
  materialPendingPerPlayer: 10,
};

const PLAYER_COOKIE = 'pm_player';
const ADMIN_COOKIE = 'pm_admin';
const ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;

// ---------- helpers ----------
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

const enc = new TextEncoder();
const nowIso = () => new Date().toISOString();
const addMs = (ms: number) => new Date(Date.now() + ms).toISOString();

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomToken(n = 32): string { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }
function randomId(prefix: string): string { return prefix + randomToken(12); }

async function sha256(text: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))));
}
async function hmac(key: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text))));
}
/** Constant-time comparison of two equal-length strings. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function pepper(env: Env): string {
  if (!env.PIN_PEPPER || env.PIN_PEPPER.length < 16) throw new HttpError(503, 'The server is not set up yet (missing PIN_PEPPER).');
  return env.PIN_PEPPER;
}
/** PINs have little entropy, so the real protection is the secret pepper plus online lockouts. */
const hashPin = (env: Env, salt: string, pin: string) => hmac(pepper(env), `pin:${salt}:${pin}`);

export function normaliseName(raw: unknown): { name: string; key: string } {
  const name = String(raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name) throw new HttpError(400, 'Enter a first name.');
  if (name.length > 30) throw new HttpError(400, 'Names can be up to 30 characters.');
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(name)) throw new HttpError(400, 'Names can use letters, spaces, hyphens, dots and apostrophes.');
  return { name, key: name.toLocaleLowerCase('en') };
}
export function checkPin(raw: unknown): string {
  const pin = String(raw ?? '');
  if (!/^\d{4,8}$/.test(pin)) throw new HttpError(400, 'A PIN is 4 to 8 digits.');
  return pin;
}

function cookies(req: Request): Map<string, string> {
  const m = new Map<string, string>();
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) m.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return m;
}
function setCookie(env: Env, name: string, value: string, maxAgeSec: number): string {
  const secure = env.INSECURE_COOKIES === '1' ? '' : '; Secure';
  return `${name}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${secure}`;
}

async function readJson(req: Request, maxBytes = 20_000): Promise<Record<string, unknown>> {
  const buf = await readBody(req, maxBytes);
  try { const v = JSON.parse(new TextDecoder().decode(buf)); if (v && typeof v === 'object') return v as Record<string, unknown>; } catch { /* fallthrough */ }
  throw new HttpError(400, 'Bad request.');
}
async function readBody(req: Request, maxBytes: number): Promise<Uint8Array> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > maxBytes) throw new HttpError(413, 'That is too large to save.');
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.byteLength > maxBytes) throw new HttpError(413, 'That is too large to save.');
  return buf;
}

function clientIp(req: Request): string { return req.headers.get('cf-connecting-ip') ?? 'local'; }

// ---------- rate limiting ----------
async function failuresFor(env: Env, key: string): Promise<number> {
  const row = await env.DB.prepare('SELECT count, window_start FROM login_failures WHERE key = ?').bind(key).first<{ count: number; window_start: string }>();
  if (!row) return 0;
  if (Date.parse(row.window_start) + LIMITS.failureWindowMinutes * 60_000 < Date.now()) return 0;
  return row.count;
}
async function noteFailure(env: Env, key: string): Promise<void> {
  const current = await failuresFor(env, key);
  if (current === 0) await env.DB.prepare('INSERT INTO login_failures (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start').bind(key, nowIso()).run();
  else await env.DB.prepare('UPDATE login_failures SET count = count + 1 WHERE key = ?').bind(key).run();
}

// ---------- sessions ----------
interface Who { kind: 'player' | 'admin'; playerId: string | null }

async function createSession(env: Env, kind: 'player' | 'admin', playerId: string | null): Promise<string> {
  const token = randomToken();
  const ms = kind === 'admin' ? LIMITS.adminSessionHours * 3600_000 : LIMITS.playerSessionDays * 86400_000;
  await env.DB.prepare('INSERT INTO auth_sessions (token_hash, kind, player_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), kind, playerId, nowIso(), addMs(ms)).run();
  return setCookie(env, kind === 'admin' ? ADMIN_COOKIE : PLAYER_COOKIE, token, Math.floor(ms / 1000));
}

async function whoIs(env: Env, req: Request, kind: 'player' | 'admin'): Promise<Who | null> {
  const token = cookies(req).get(kind === 'admin' ? ADMIN_COOKIE : PLAYER_COOKIE);
  if (!token || token.length > 100) return null;
  const row = await env.DB.prepare('SELECT kind, player_id, expires_at FROM auth_sessions WHERE token_hash = ?').bind(await sha256(token)).first<{ kind: string; player_id: string | null; expires_at: string }>();
  if (!row || row.kind !== kind || Date.parse(row.expires_at) < Date.now()) return null;
  return { kind, playerId: row.player_id };
}

async function requirePlayer(env: Env, req: Request): Promise<{ id: string; name: string; reset_epoch: number }> {
  const who = await whoIs(env, req, 'player');
  if (!who?.playerId) throw new HttpError(401, 'Please sign in.');
  const p = await env.DB.prepare('SELECT id, name, reset_epoch FROM players WHERE id = ?').bind(who.playerId).first<{ id: string; name: string; reset_epoch: number }>();
  if (!p) throw new HttpError(401, 'Please sign in.');
  return p;
}
async function requireAdmin(env: Env, req: Request): Promise<void> {
  if (!(await whoIs(env, req, 'admin'))) throw new HttpError(401, 'Admin sign-in needed.');
}

// ---------- chunked blob storage ----------
function splitChunks(bytes: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.byteLength; i += LIMITS.chunkBytes) out.push(bytes.subarray(i, i + LIMITS.chunkBytes));
  if (!out.length) out.push(new Uint8Array(0));
  return out;
}
function joinChunks(rows: { data: unknown }[]): Uint8Array {
  const parts = rows.map((r) => (r.data instanceof Uint8Array ? r.data : r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : new Uint8Array(r.data as number[])));
  const total = parts.reduce((n, p) => n + p.byteLength, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}
function bytesResponse(bytes: Uint8Array, headers: Record<string, string>): Response {
  return new Response(bytes as BodyInit, { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store', ...headers } });
}

async function readSave(env: Env, playerId: string): Promise<{ rev: number; updatedAt: string; bytes: Uint8Array } | null> {
  const s = await env.DB.prepare('SELECT rev, updated_at FROM saves WHERE player_id = ?').bind(playerId).first<{ rev: number; updated_at: string }>();
  if (!s) return null;
  const rows = await env.DB.prepare('SELECT data FROM save_chunks WHERE player_id = ? AND rev = ? ORDER BY idx').bind(playerId, s.rev).all<{ data: unknown }>();
  return { rev: s.rev, updatedAt: s.updated_at, bytes: joinChunks(rows.results) };
}

function cleanSummary(raw: string | null): string {
  if (!raw) return '{}';
  try {
    const text = new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
    if (text.length > LIMITS.summaryChars) return '{}';
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? JSON.stringify(v) : '{}';
  } catch { return '{}'; }
}

/** Admin "reset progress": the account (name, PIN, sign-ins, alerts) stays; the game, files and gifts go. */
async function resetPlayerProgress(env: Env, playerId: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM save_chunks WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM saves WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM file_chunks WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM files WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM grants WHERE player_id = ?').bind(playerId),
    env.DB.prepare('UPDATE players SET reset_epoch = reset_epoch + 1 WHERE id = ?').bind(playerId),
  ]);
}

async function deletePlayerData(env: Env, playerId: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM save_chunks WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM saves WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM file_chunks WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM files WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM grants WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM inbox WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM material_chunks WHERE drop_id IN (SELECT id FROM material_drops WHERE player_id = ?)').bind(playerId),
    env.DB.prepare('DELETE FROM material_files WHERE drop_id IN (SELECT id FROM material_drops WHERE player_id = ?)').bind(playerId),
    env.DB.prepare('DELETE FROM material_drops WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM push_subs WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM auth_sessions WHERE player_id = ?').bind(playerId),
    env.DB.prepare('DELETE FROM players WHERE id = ?').bind(playerId),
  ]);
}

// ---------- study material uploaded by the admin ----------
async function dropFiles(env: Env, dropId: string) {
  return (await env.DB.prepare('SELECT idx, name, type, size, uploaded FROM material_files WHERE drop_id = ? ORDER BY idx').bind(dropId).all<{ idx: number; name: string; type: string; size: number; uploaded: number }>()).results;
}
async function deleteDropBytes(env: Env, dropId: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM material_chunks WHERE drop_id = ?').bind(dropId),
    env.DB.prepare('DELETE FROM material_files WHERE drop_id = ?').bind(dropId),
  ]);
}
async function readDropFile(env: Env, dropId: string, idx: number): Promise<Uint8Array> {
  const rows = await env.DB.prepare('SELECT data FROM material_chunks WHERE drop_id = ? AND file_idx = ? ORDER BY idx').bind(dropId, idx).all<{ data: unknown }>();
  if (!rows.results.length) throw new HttpError(404, 'Not found.');
  return joinChunks(rows.results);
}
const cleanText = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

// ---------- routes ----------
// ---------- shop prices (admin-set; anything missing uses the game's default price) ----------
async function loadShopPrices(db: D1Database) {
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'shop_prices'").first<{ value: string }>();
  try { return cleanPrices(row ? JSON.parse(row.value) : null); } catch { return cleanPrices(null); }
}

async function route(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, '');
  const method = req.method;
  // CSRF: every state-changing call must carry a custom header (cannot be sent cross-site without CORS, which we never allow).
  if (method !== 'GET' && method !== 'HEAD' && req.headers.get('x-pokermans') !== '1') throw new HttpError(403, 'Forbidden.');

  // --- public ---
  if (path === '/api/health' && method === 'GET') return json({ ok: true, server: 'pokermans', version: 1 });

  if (path === '/api/me' && method === 'GET') {
    const who = await whoIs(env, req, 'player');
    if (!who?.playerId) return json({ server: true, player: null });
    const p = await env.DB.prepare('SELECT id, name FROM players WHERE id = ?').bind(who.playerId).first<{ id: string; name: string }>();
    return json({ server: true, player: p ?? null });
  }

  if (path === '/api/login' && method === 'POST') {
    const body = await readJson(req);
    const ipKey = `ip:${clientIp(req)}`;
    if ((await failuresFor(env, ipKey)) >= LIMITS.ipFailuresPerWindow) throw new HttpError(429, 'Too many tries. Wait 15 minutes and try again.');
    let nameKey: string; let pin: string;
    try { nameKey = normaliseName(body.name).key; pin = checkPin(body.pin); } catch (e) { await noteFailure(env, ipKey); throw e; }
    const p = await env.DB.prepare('SELECT id, name, pin_salt, pin_hash, failed_count, locked_until FROM players WHERE name_key = ?').bind(nameKey)
      .first<{ id: string; name: string; pin_salt: string; pin_hash: string; failed_count: number; locked_until: string | null }>();
    if (p?.locked_until && Date.parse(p.locked_until) > Date.now()) throw new HttpError(429, 'Too many wrong PINs. Wait 15 minutes, or ask the admin to reset the PIN.');
    const ok = p ? safeEqual(await hashPin(env, p.pin_salt, pin), p.pin_hash) : (await hashPin(env, 'none', pin), false);
    if (!p || !ok) {
      await noteFailure(env, ipKey);
      if (p) {
        const fails = p.failed_count + 1;
        const lock = fails >= LIMITS.pinFailuresBeforeLock ? addMs(LIMITS.pinLockMinutes * 60_000) : null;
        await env.DB.prepare('UPDATE players SET failed_count = ?, locked_until = ? WHERE id = ?').bind(lock ? 0 : fails, lock, p.id).run();
      }
      throw new HttpError(401, "That name and PIN don't match.");
    }
    await env.DB.prepare('UPDATE players SET failed_count = 0, locked_until = NULL, last_seen_at = ? WHERE id = ?').bind(nowIso(), p.id).run();
    const cookie = await createSession(env, 'player', p.id);
    return json({ player: { id: p.id, name: p.name } }, 200, { 'set-cookie': cookie });
  }

  if (path === '/api/logout' && method === 'POST') {
    const token = cookies(req).get(PLAYER_COOKIE);
    if (token) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'set-cookie': setCookie(env, PLAYER_COOKIE, '', 0) });
  }

  // --- player: save ---
  if (path === '/api/save') {
    const me = await requirePlayer(env, req);
    if (method === 'GET') {
      const s = await readSave(env, me.id);
      const epoch = { 'x-pm-epoch': String(me.reset_epoch ?? 0) };
      if (!s) return json({ rev: 0 }, 404, epoch);
      return bytesResponse(s.bytes, { 'x-pm-rev': String(s.rev), 'x-pm-updated': s.updatedAt, ...epoch });
    }
    if (method === 'PUT') {
      const base = Number(req.headers.get('x-pm-base-rev') ?? 'NaN');
      if (!Number.isInteger(base) || base < 0) throw new HttpError(400, 'Missing base revision.');
      // After an admin reset, a device still holding the old game must clear it first (it learns how from GET).
      const sentEpoch = Number(req.headers.get('x-pm-epoch') ?? '0');
      if ((me.reset_epoch ?? 0) !== sentEpoch) return json({ error: 'reset', epoch: me.reset_epoch ?? 0 }, 409, { 'x-pm-epoch': String(me.reset_epoch ?? 0) });
      const bytes = await readBody(req, LIMITS.saveBytes);
      const cur = await env.DB.prepare('SELECT rev FROM saves WHERE player_id = ?').bind(me.id).first<{ rev: number }>();
      const curRev = cur?.rev ?? 0;
      if (curRev !== base) return json({ error: 'conflict', rev: curRev }, 409);
      const rev = curRev + 1;
      const chunks = splitChunks(bytes);
      const stmts: D1PreparedStatement[] = chunks.map((c, i) => env.DB.prepare('INSERT INTO save_chunks (player_id, rev, idx, data) VALUES (?, ?, ?, ?)').bind(me.id, rev, i, c));
      // Only switch the pointer if nobody else moved it meanwhile (the batch is one transaction).
      stmts.push(cur
        ? env.DB.prepare('UPDATE saves SET rev = ?, updated_at = ?, size = ?, chunks = ?, summary = ? WHERE player_id = ? AND rev = ?').bind(rev, nowIso(), bytes.byteLength, chunks.length, cleanSummary(req.headers.get('x-pm-summary')), me.id, curRev)
        : env.DB.prepare('INSERT INTO saves (player_id, rev, updated_at, size, chunks, summary) VALUES (?, ?, ?, ?, ?, ?)').bind(me.id, rev, nowIso(), bytes.byteLength, chunks.length, cleanSummary(req.headers.get('x-pm-summary'))));
      try { await env.DB.batch(stmts); } catch { return json({ error: 'conflict' }, 409); }
      const now = await env.DB.prepare('SELECT rev FROM saves WHERE player_id = ?').bind(me.id).first<{ rev: number }>();
      if (now?.rev !== rev) {
        await env.DB.prepare('DELETE FROM save_chunks WHERE player_id = ? AND rev = ?').bind(me.id, rev).run();
        return json({ error: 'conflict', rev: now?.rev ?? 0 }, 409);
      }
      await env.DB.batch([
        env.DB.prepare('DELETE FROM save_chunks WHERE player_id = ? AND rev < ?').bind(me.id, rev),
        env.DB.prepare('UPDATE players SET last_seen_at = ? WHERE id = ?').bind(nowIso(), me.id),
      ]);
      return json({ rev });
    }
  }

  // --- player: study files ---
  if (path === '/api/files' && method === 'GET') {
    const me = await requirePlayer(env, req);
    const rows = await env.DB.prepare('SELECT id, size FROM files WHERE player_id = ? ORDER BY id').bind(me.id).all<{ id: string; size: number }>();
    return json({ files: rows.results });
  }
  const fileMatch = /^\/api\/files\/([^/]+)$/.exec(path);
  if (fileMatch) {
    const me = await requirePlayer(env, req);
    const id = decodeURIComponent(fileMatch[1]);
    if (!ID_RE.test(id)) throw new HttpError(400, 'Bad file id.');
    if (method === 'GET') {
      const rows = await env.DB.prepare('SELECT data FROM file_chunks WHERE player_id = ? AND file_id = ? ORDER BY idx').bind(me.id, id).all<{ data: unknown }>();
      if (!rows.results.length) throw new HttpError(404, 'Not found.');
      return bytesResponse(joinChunks(rows.results), {});
    }
    if (method === 'PUT') {
      const exists = await env.DB.prepare('SELECT id FROM files WHERE player_id = ? AND id = ?').bind(me.id, id).first();
      if (exists) return json({ ok: true, existed: true });
      const bytes = await readBody(req, LIMITS.fileBytes);
      const chunks = splitChunks(bytes);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM file_chunks WHERE player_id = ? AND file_id = ?').bind(me.id, id),
        ...chunks.map((c, i) => env.DB.prepare('INSERT INTO file_chunks (player_id, file_id, idx, data) VALUES (?, ?, ?, ?)').bind(me.id, id, i, c)),
        env.DB.prepare('INSERT INTO files (player_id, id, size, chunks, created_at) VALUES (?, ?, ?, ?, ?)').bind(me.id, id, bytes.byteLength, chunks.length, nowIso()),
      ]);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM file_chunks WHERE player_id = ? AND file_id = ?').bind(me.id, id),
        env.DB.prepare('DELETE FROM files WHERE player_id = ? AND id = ?').bind(me.id, id),
      ]);
      return json({ ok: true });
    }
  }

  // --- player: study material the admin uploaded for them ---
  if (path === '/api/materials' && method === 'GET') {
    const me = await requirePlayer(env, req);
    const drops = (await env.DB.prepare(`SELECT id, subject, unit, note, created_at AS createdAt FROM material_drops WHERE player_id = ? AND ready_at IS NOT NULL AND applied_at IS NULL${url.searchParams.get('sets') === '1' ? '' : ' AND set_id IS NULL'} ORDER BY created_at`).bind(me.id).all<{ id: string; subject: string; unit: string | null; note: string | null; createdAt: string }>()).results;
    const out = [];
    for (const d of drops) out.push({ ...d, files: (await dropFiles(env, d.id)).map((f) => ({ idx: f.idx, name: f.name, type: f.type, size: f.size })) });
    return json({ drops: out });
  }
  const matFile = /^\/api\/materials\/([^/]+)\/files\/(\d+)$/.exec(path);
  if (matFile && method === 'GET') {
    const me = await requirePlayer(env, req);
    const d = await env.DB.prepare('SELECT id FROM material_drops WHERE id = ? AND player_id = ? AND applied_at IS NULL').bind(decodeURIComponent(matFile[1]), me.id).first<{ id: string }>();
    if (!d) throw new HttpError(404, 'Not found.');
    return bytesResponse(await readDropFile(env, d.id, Number(matFile[2])), {});
  }
  const matApplied = /^\/api\/materials\/([^/]+)\/applied$/.exec(path);
  if (matApplied && method === 'POST') {
    const me = await requirePlayer(env, req);
    const dropId = decodeURIComponent(matApplied[1]);
    const r = await env.DB.prepare('UPDATE material_drops SET applied_at = ? WHERE id = ? AND player_id = ? AND applied_at IS NULL').bind(nowIso(), dropId, me.id).run();
    // The device has its own copy now (and syncs it like any upload): don't keep a second one here.
    if (r.meta?.changes) await deleteDropBytes(env, dropId);
    return json({ ok: true });
  }

  // --- player: gifts from the admin ---
  if (path === '/api/grants' && method === 'GET') {
    const me = await requirePlayer(env, req);
    const rows = await env.DB.prepare('SELECT id, kind, amount, pack_def_id AS packDefId, card_id AS cardId, note, created_at AS createdAt FROM grants WHERE player_id = ? AND applied_at IS NULL AND (available_at IS NULL OR available_at <= ?) ORDER BY created_at').bind(me.id, nowIso()).all();
    return json({ grants: rows.results });
  }
  const grantApplied = /^\/api\/grants\/([^/]+)\/applied$/.exec(path);
  if (grantApplied && method === 'POST') {
    const me = await requirePlayer(env, req);
    await env.DB.prepare('UPDATE grants SET applied_at = ? WHERE id = ? AND player_id = ? AND applied_at IS NULL').bind(nowIso(), decodeURIComponent(grantApplied[1]), me.id).run();
    return json({ ok: true });
  }

  // --- player: gift alerts on this device (Web Push) ---
  if (path === '/api/push/key' && method === 'GET') {
    await requirePlayer(env, req);
    const k = parseVapidKey(env.VAPID_KEY);
    return json({ key: k ? vapidPublicKey(k) : null });
  }
  if (path === '/api/push/subscribe' && method === 'POST') {
    const me = await requirePlayer(env, req);
    if (!parseVapidKey(env.VAPID_KEY)) throw new HttpError(503, 'Gift alerts aren’t set up on this server.');
    const body = await readJson(req);
    const endpoint = String(body.endpoint ?? '');
    const keys = (body.keys ?? {}) as Record<string, unknown>;
    const p256dh = String(keys.p256dh ?? ''), auth = String(keys.auth ?? '');
    if (!isPushEndpoint(endpoint) || !/^[A-Za-z0-9_-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,100}$/.test(auth)) throw new HttpError(400, 'This browser’s alert details weren’t accepted.');
    await env.DB.prepare('INSERT INTO push_subs (endpoint, player_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET player_id = excluded.player_id, p256dh = excluded.p256dh, auth = excluded.auth').bind(endpoint, me.id, p256dh, auth, nowIso()).run();
    // Keep only the newest few devices per player.
    await env.DB.prepare('DELETE FROM push_subs WHERE player_id = ? AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE player_id = ? ORDER BY created_at DESC LIMIT ?)').bind(me.id, me.id, LIMITS.pushSubsPerPlayer).run();
    return json({ ok: true });
  }
  if (path === '/api/push/unsubscribe' && method === 'POST') {
    const me = await requirePlayer(env, req);
    const body = await readJson(req);
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND player_id = ?').bind(String(body.endpoint ?? ''), me.id).run();
    return json({ ok: true });
  }

  // --- admin ---
  // ---------- reading photos with Claude ----------
  // Shop prices are the same for every player and contain nothing private.
  if (path === '/api/shop/prices' && method === 'GET') return json({ prices: await loadShopPrices(env.DB) });

  if (path === '/api/ai/status' && method === 'GET') {
    const p = await requirePlayer(env, req);
    return json({ ...(await availability(env, p.id)), model: AI_MODEL });
  }
  if (path === '/api/ai/read-page' && method === 'POST') {
    const p = await requirePlayer(env, req);
    const img = await readBody(req, AI_LIMITS.imageBytes);
    try {
      const r = await readPage(env, p.id, img);
      return json({ text: r.text, readability: r.readability, note: r.note });
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }

  if (path === '/api/ai/make-questions' && method === 'POST') {
    const p = await requirePlayer(env, req);
    const body = await readJson(req, 64_000);
    try {
      const r = await writeQuestions(env, p.id, parseWriterRequest(body));
      return json({ summary: r.summary, concepts: r.concepts, questions: r.questions });
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }

  if ((path === '/api/ai/answer-review' || path === '/api/ai/apply-key' || path === '/api/ai/find-sections') && method === 'POST') {
    const p = await requirePlayer(env, req);
    const body = await readJson(req, path === '/api/ai/find-sections' ? 256_000 : REVIEW_LIMITS.bodyBytes);
    try {
      if (path === '/api/ai/answer-review') { const r = await reviewQuestions(env, p.id, parseReviewRequest(body)); return json({ concepts: r.concepts, questions: r.questions }); }
      if (path === '/api/ai/apply-key') { const r = await matchKey(env, p.id, parseKeyRequest(body)); return json({ matches: r.matches }); }
      return json(await findSections(env, p.id, body));
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }

  if (path === '/api/ai/more-questions' && method === 'POST') {
    const p = await requirePlayer(env, req);
    const body = await readJson(req, MORE_LIMITS.bodyBytes);
    try {
      return json({ questions: (await moreQuestions(env, p.id, parseMoreRequest(body))).questions });
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }

  if (path === '/api/ai/fix-question' && method === 'POST') {
    const p = await requirePlayer(env, req);
    const body = await readJson(req, 32_000);
    try {
      const r = await fixQuestion(env, p.id, parseFixRequest(body));
      return json({ verdict: r.verdict, explanation: r.explanation, question: r.question });
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(e.status, e.message);
      throw e;
    }
  }

  if (path === '/api/inbox' && method === 'POST') {
    const p = await requirePlayer(env, req);
    const body = await readJson(req, 16_000);
    const kind = body.kind === 'report' ? 'report' : body.kind === 'feedback' ? 'feedback' : null;
    if (!kind) throw new HttpError(400, 'Unknown message kind.');
    const message = String(body.message ?? '').trim().slice(0, LIMITS.inboxMessageChars);
    if (!message) throw new HttpError(400, 'Type a message first.');
    let context: string | null = null;
    if (body.context && typeof body.context === 'object') {
      context = JSON.stringify(body.context);
      if (context.length > LIMITS.inboxContextChars) throw new HttpError(413, 'That report is too long to send.');
    }
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM inbox WHERE player_id = ? AND created_at > ?').bind(p.id, since).first<{ n: number }>();
    if ((recent?.n ?? 0) >= LIMITS.inboxPerPlayerPerDay) throw new HttpError(429, `You've sent ${LIMITS.inboxPerPlayerPerDay} messages today. Try again tomorrow.`);
    const id = randomId('in_');
    await env.DB.prepare('INSERT INTO inbox (id, player_id, kind, message, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, p.id, kind, message, context, new Date().toISOString()).run();
    return json({ id }, 201);
  }

  if (path === '/api/admin/login' && method === 'POST') {
    if (!env.ADMIN_PASSWORD) throw new HttpError(503, 'The admin password has not been set up yet.');
    const key = `admin:${clientIp(req)}`;
    if ((await failuresFor(env, key)) >= LIMITS.adminFailuresPerWindow) throw new HttpError(429, 'Too many tries. Wait 15 minutes and try again.');
    const body = await readJson(req);
    const given = String(body.password ?? '');
    const ok = safeEqual(await hmac(pepper(env), `admin:${given}`), await hmac(pepper(env), `admin:${env.ADMIN_PASSWORD}`));
    if (!ok) { await noteFailure(env, key); throw new HttpError(401, 'Wrong password.'); }
    return json({ ok: true }, 200, { 'set-cookie': await createSession(env, 'admin', null) });
  }
  if (path === '/api/admin/logout' && method === 'POST') {
    const token = cookies(req).get(ADMIN_COOKIE);
    if (token) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'set-cookie': setCookie(env, ADMIN_COOKIE, '', 0) });
  }
  if (path === '/api/admin/me' && method === 'GET') {
    return json({ admin: !!(await whoIs(env, req, 'admin')), configured: !!env.ADMIN_PASSWORD && !!env.PIN_PEPPER });
  }

  if (path.startsWith('/api/admin/')) {
    await requireAdmin(env, req);

    if (path === '/api/admin/players' && method === 'GET') {
      const rows = await env.DB.prepare(`SELECT p.id, p.name, p.created_at AS createdAt, p.last_seen_at AS lastSeenAt, p.locked_until AS lockedUntil,
          s.rev, s.updated_at AS savedAt, s.size, s.summary,
          (SELECT COUNT(*) FROM grants g WHERE g.player_id = p.id AND g.applied_at IS NULL) AS pendingGrants,
          (SELECT COUNT(*) FROM push_subs ps WHERE ps.player_id = p.id) AS alertDevices,
          (SELECT COUNT(*) FROM material_drops md WHERE md.player_id = p.id AND md.applied_at IS NULL) AS pendingMaterials
        FROM players p LEFT JOIN saves s ON s.player_id = p.id ORDER BY p.name_key`).all<Record<string, unknown>>();
      return json({ players: rows.results.map((r) => ({ ...r, summary: r.summary ? JSON.parse(String(r.summary)) : null })) });
    }
    if (path === '/api/admin/players' && method === 'POST') {
      const body = await readJson(req);
      const { name, key } = normaliseName(body.name);
      const pin = checkPin(body.pin);
      if (await env.DB.prepare('SELECT id FROM players WHERE name_key = ?').bind(key).first()) throw new HttpError(409, `There is already a player called ${name}. Add a last initial to tell them apart.`);
      const id = randomId('pl_');
      const salt = randomToken(16);
      await env.DB.prepare('INSERT INTO players (id, name, name_key, pin_salt, pin_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, name, key, salt, await hashPin(env, salt, pin), nowIso()).run();
      return json({ player: { id, name } }, 201);
    }
    const pm = /^\/api\/admin\/players\/([^/]+)(\/[a-z]+)?$/.exec(path);
    if (pm) {
      const id = decodeURIComponent(pm[1]);
      const sub = pm[2] ?? '';
      const p = await env.DB.prepare('SELECT id, name FROM players WHERE id = ?').bind(id).first<{ id: string; name: string }>();
      if (!p) throw new HttpError(404, 'No such player.');
      if (sub === '' && method === 'DELETE') { await deletePlayerData(env, id); return json({ ok: true }); }
      if (sub === '/reset' && method === 'POST') { await resetPlayerProgress(env, id); return json({ ok: true }); }
      if (sub === '/pin' && method === 'POST') {
        const pin = checkPin((await readJson(req)).pin);
        const salt = randomToken(16);
        await env.DB.batch([
          env.DB.prepare('UPDATE players SET pin_salt = ?, pin_hash = ?, failed_count = 0, locked_until = NULL WHERE id = ?').bind(salt, await hashPin(env, salt, pin), id),
          env.DB.prepare('DELETE FROM auth_sessions WHERE player_id = ?').bind(id),
        ]);
        return json({ ok: true });
      }
      if (sub === '/name' && method === 'POST') {
        const { name, key } = normaliseName((await readJson(req)).name);
        const clash = await env.DB.prepare('SELECT id FROM players WHERE name_key = ? AND id != ?').bind(key, id).first();
        if (clash) throw new HttpError(409, `There is already a player called ${name}.`);
        await env.DB.prepare('UPDATE players SET name = ?, name_key = ? WHERE id = ?').bind(name, key, id).run();
        return json({ ok: true });
      }
      if (sub === '/save' && method === 'GET') {
        const s = await readSave(env, id);
        if (!s) return json({ rev: 0 }, 404);
        return bytesResponse(s.bytes, { 'x-pm-rev': String(s.rev), 'x-pm-updated': s.updatedAt });
      }
      if (sub === '/materials' && method === 'GET') {
        const drops = (await env.DB.prepare('SELECT id, subject, unit, note, file_count AS fileCount, created_at AS createdAt, ready_at AS readyAt, applied_at AS appliedAt FROM material_drops WHERE player_id = ? ORDER BY created_at DESC LIMIT 50').bind(id).all()).results;
        return json({ drops });
      }
      if (sub === '/materials' && method === 'POST') {
        const body = await readJson(req);
        const subject = cleanText(body.subject, LIMITS.materialSubjectChars);
        if (!subject) throw new HttpError(400, 'Type the subject first.');
        const unit = cleanText(body.unit, LIMITS.materialSubjectChars) || null;
        const note = cleanText(body.note, 120) || null;
        const files = Array.isArray(body.files) ? body.files : [];
        if (!files.length) throw new HttpError(400, 'Choose at least one file.');
        if (files.length > LIMITS.materialFilesPerDrop) throw new HttpError(400, `Send up to ${LIMITS.materialFilesPerDrop} files at a time.`);
        const pending = await env.DB.prepare('SELECT COUNT(*) AS n FROM material_drops WHERE player_id = ? AND applied_at IS NULL').bind(id).first<{ n: number }>();
        if ((pending?.n ?? 0) >= LIMITS.materialPendingPerPlayer) throw new HttpError(429, `${p.name} already has ${LIMITS.materialPendingPerPlayer} uploads waiting. They arrive next time ${p.name} opens PokerMans.`);
        const did = randomId('md_');
        await env.DB.batch([
          env.DB.prepare('INSERT INTO material_drops (id, player_id, subject, unit, note, file_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(did, id, subject, unit, note, files.length, nowIso()),
          ...files.map((f: unknown, i: number) => {
            const o = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
            return env.DB.prepare('INSERT INTO material_files (drop_id, idx, name, type) VALUES (?, ?, ?, ?)').bind(did, i, cleanText(o.name, 200) || `file-${i + 1}`, cleanText(o.type, 100) || 'application/octet-stream');
          }),
        ]);
        return json({ id: did }, 201);
      }
      if (sub === '/grants' && method === 'GET') {
        const rows = await env.DB.prepare('SELECT id, kind, amount, pack_def_id AS packDefId, card_id AS cardId, note, created_at AS createdAt, available_at AS availableAt, notified_at AS notifiedAt, applied_at AS appliedAt FROM grants WHERE player_id = ? ORDER BY created_at DESC').bind(id).all();
        return json({ grants: rows.results });
      }
      if (sub === '/grants' && method === 'POST') {
        const body = await readJson(req);
        const kind = body.kind === 'pack' ? 'pack' : body.kind === 'rp' ? 'rp' : body.kind === 'card' ? 'card' : null;
        const amount = Number(body.amount);
        if (!kind) throw new HttpError(400, 'Choose RP, a pack or a card.');
        const max = kind === 'rp' ? LIMITS.maxGrantRp : kind === 'card' ? LIMITS.maxGrantCards : LIMITS.maxGrantPacks;
        if (!Number.isInteger(amount) || amount < 1 || amount > max) throw new HttpError(400, `Amount must be 1 to ${max}.`);
        const packDefId = kind === 'pack' ? String(body.packDefId ?? '') : null;
        if (kind === 'pack' && !ID_RE.test(packDefId!)) throw new HttpError(400, 'Choose a pack.');
        const cardId = kind === 'card' ? String(body.cardId ?? '') : null;
        if (kind === 'card' && !ID_RE.test(cardId!)) throw new HttpError(400, 'Choose a card.');
        const note = String(body.note ?? '').slice(0, 120) || null;
        let availableAt: string | null = null;
        if (body.sendAt != null && body.sendAt !== '') {
          const t = Date.parse(String(body.sendAt));
          if (!Number.isFinite(t)) throw new HttpError(400, 'That send time isn’t a date.');
          if (t > Date.now() + LIMITS.maxGrantScheduleDays * 86_400_000) throw new HttpError(400, `Schedule it within ${LIMITS.maxGrantScheduleDays} days.`);
          if (t > Date.now()) availableAt = new Date(t).toISOString();
        }
        const gid = randomId('gr_');
        await env.DB.prepare('INSERT INTO grants (id, player_id, kind, amount, pack_def_id, card_id, note, created_at, available_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(gid, id, kind, amount, packDefId, cardId, note, nowIso(), availableAt).run();
        if (!availableAt) await notifyDueGifts(env, id);
        return json({ id: gid, availableAt }, 201);
      }
    }
    if (path === '/api/admin/prices' && method === 'GET') return json({ prices: await loadShopPrices(env.DB) });
    if (path === '/api/admin/prices' && method === 'POST') {
      const body = await readJson(req);
      const prices = cleanPrices(body.prices);
      await env.DB.prepare("INSERT INTO app_settings (key, value) VALUES ('shop_prices', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(prices)).run();
      return json({ ok: true, prices });
    }
    if (path === '/api/admin/ai' && method === 'GET') {
      const [cap, used] = await Promise.all([capCents(env.DB), monthUsage(env.DB)]);
      return json({ configured: !!env.ANTHROPIC_API_KEY, model: AI_MODEL, capCents: cap, spentCents: Math.round(used.costMicros / 100) / 100, pagesThisMonth: used.pages, pagesPerPlayerPerDay: AI_LIMITS.pagesPerPlayerPerDay });
    }
    if (path === '/api/admin/ai' && method === 'POST') {
      const body = await readJson(req);
      const cents = Math.round(Number(body.capCents));
      if (!Number.isFinite(cents) || cents < 0 || cents > AI_LIMITS.maxMonthlyCapCents) throw new HttpError(400, `Choose a monthly limit between $0 and $${AI_LIMITS.maxMonthlyCapCents / 100}.`);
      await setCapCents(env.DB, cents);
      return json({ ok: true, capCents: cents });
    }
    if (path === '/api/admin/inbox' && method === 'GET') {
      const rows = await env.DB.prepare(`SELECT i.id, i.kind, i.message, i.context, i.created_at AS createdAt, i.done_at AS doneAt, p.name AS playerName
        FROM inbox i LEFT JOIN players p ON p.id = i.player_id ORDER BY (i.done_at IS NOT NULL), i.created_at DESC LIMIT 300`).all<{ id: string; kind: string; message: string; context: string | null; createdAt: string; doneAt: string | null; playerName: string | null }>();
      return json({ items: rows.results.map((r) => ({ ...r, context: r.context ? JSON.parse(r.context) : null })) });
    }
    const im = /^\/api\/admin\/inbox\/([^/]+)$/.exec(path);
    if (im && method === 'POST') {
      const body = await readJson(req);
      await env.DB.prepare('UPDATE inbox SET done_at = ? WHERE id = ?').bind(body.done ? new Date().toISOString() : null, decodeURIComponent(im[1])).run();
      return json({ ok: true });
    }
    if (im && method === 'DELETE') {
      await env.DB.prepare('DELETE FROM inbox WHERE id = ?').bind(decodeURIComponent(im[1])).run();
      return json({ ok: true });
    }
    // --- admin: ready-made question sets ---
    if (path === '/api/admin/sets' && method === 'GET') {
      const sets = (await env.DB.prepare('SELECT id, title, subject, units, question_count AS questions, size, created_at AS createdAt FROM question_sets ORDER BY created_at DESC').all<{ id: string; units: string }>()).results;
      const sent = (await env.DB.prepare('SELECT d.set_id AS setId, d.player_id AS playerId, p.name, d.created_at AS sentAt, d.applied_at AS appliedAt FROM material_drops d JOIN players p ON p.id = d.player_id WHERE d.set_id IS NOT NULL ORDER BY d.created_at').all<{ setId: string }>()).results;
      return json({ sets: sets.map((s) => ({ ...s, units: JSON.parse(s.units) as string[], sent: sent.filter((x) => x.setId === s.id) })) });
    }
    if (path === '/api/admin/sets' && method === 'POST') {
      const bytes = await readBody(req, SET_LIMITS.bytes);
      let raw: unknown;
      try { raw = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new HttpError(400, 'This isn’t a PokerMans question set.'); }
      const { set, problems } = parseQuestionSet(raw);
      if (!set) throw new HttpError(400, `This set can’t be added. ${problems.slice(0, 5).join(' ')}${problems.length > 5 ? ` And ${problems.length - 5} more.` : ''}`);
      const clean = new TextEncoder().encode(JSON.stringify(set));
      const id = randomId('qs_');
      await env.DB.batch([
        env.DB.prepare('INSERT INTO question_sets (id, title, subject, units, question_count, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, set.title, set.subject, JSON.stringify(set.units.map((u) => u.name)), countQuestions(set), clean.byteLength, nowIso()),
        ...splitChunks(clean).map((c, i) => env.DB.prepare('INSERT INTO question_set_chunks (set_id, idx, data) VALUES (?, ?, ?)').bind(id, i, c)),
      ]);
      return json({ id }, 201);
    }
    const sm = /^\/api\/admin\/sets\/([^/]+)(\/send)?$/.exec(path);
    if (sm) {
      const s = await env.DB.prepare('SELECT id, subject, size FROM question_sets WHERE id = ?').bind(decodeURIComponent(sm[1])).first<{ id: string; subject: string; size: number }>();
      if (!s) throw new HttpError(404, 'No such question set.');
      if (!sm[2] && method === 'GET') return bytesResponse(joinChunks((await env.DB.prepare('SELECT data FROM question_set_chunks WHERE set_id = ? ORDER BY idx').bind(s.id).all<{ data: unknown }>()).results), {});
      if (!sm[2] && method === 'DELETE') {
        // Copies already sent stay with their players.
        await env.DB.batch([env.DB.prepare('DELETE FROM question_set_chunks WHERE set_id = ?').bind(s.id), env.DB.prepare('DELETE FROM question_sets WHERE id = ?').bind(s.id)]);
        return json({ ok: true });
      }
      if (sm[2] && method === 'POST') {
        const body = await readJson(req);
        const note = cleanText(body.note, 120) || null;
        const ids = [...new Set((Array.isArray(body.playerIds) ? body.playerIds : []).map(String))].slice(0, 100);
        if (!ids.length) throw new HttpError(400, 'Choose at least one player.');
        const players: { id: string }[] = [];
        for (const pid of ids) {
          const p = await env.DB.prepare('SELECT id FROM players WHERE id = ?').bind(pid).first<{ id: string }>();
          if (!p) throw new HttpError(404, 'One of those players no longer exists.');
          // Already on its way: don't send it twice.
          if (!(await env.DB.prepare('SELECT id FROM material_drops WHERE player_id = ? AND set_id = ? AND applied_at IS NULL').bind(pid, s.id).first())) players.push(p);
        }
        if (players.length) await env.DB.batch(players.flatMap((p) => {
          const did = randomId('md_');
          return [
            env.DB.prepare('INSERT INTO material_drops (id, player_id, subject, note, file_count, created_at, ready_at, set_id) VALUES (?, ?, ?, ?, 1, ?, ?, ?)').bind(did, p.id, s.subject, note, nowIso(), nowIso(), s.id),
            env.DB.prepare('INSERT INTO material_files (drop_id, idx, name, type, size, uploaded) VALUES (?, 0, ?, ?, ?, 1)').bind(did, 'set.json', SET_FILE_TYPE, s.size),
            env.DB.prepare('INSERT INTO material_chunks (drop_id, file_idx, idx, data) SELECT ?, 0, idx, data FROM question_set_chunks WHERE set_id = ?').bind(did, s.id),
          ];
        }));
        return json({ sent: players.length });
      }
    }
    const am = /^\/api\/admin\/materials\/([^/]+)(?:\/files\/(\d+))?$/.exec(path);
    if (am) {
      const dropId = decodeURIComponent(am[1]);
      const d = await env.DB.prepare('SELECT id, player_id, file_count, ready_at, applied_at FROM material_drops WHERE id = ?').bind(dropId).first<{ id: string; player_id: string; file_count: number; ready_at: string | null; applied_at: string | null }>();
      if (!d) throw new HttpError(404, 'No such upload.');
      if (am[2] != null && method === 'PUT') {
        const idx = Number(am[2]);
        if (d.ready_at || d.applied_at) throw new HttpError(409, 'That upload is already sent.');
        if (idx >= d.file_count) throw new HttpError(400, 'Bad file number.');
        const bytes = await readBody(req, LIMITS.fileBytes);
        if (!bytes.byteLength) throw new HttpError(400, 'That file is empty.');
        const chunks = splitChunks(bytes);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM material_chunks WHERE drop_id = ? AND file_idx = ?').bind(d.id, idx),
          ...chunks.map((c, i) => env.DB.prepare('INSERT INTO material_chunks (drop_id, file_idx, idx, data) VALUES (?, ?, ?, ?)').bind(d.id, idx, i, c)),
          env.DB.prepare('UPDATE material_files SET size = ?, uploaded = 1 WHERE drop_id = ? AND idx = ?').bind(bytes.byteLength, d.id, idx),
        ]);
        // Hand it to the player only once every file is here.
        const files = await dropFiles(env, d.id);
        if (files.length === d.file_count && files.every((f) => f.uploaded)) await env.DB.prepare('UPDATE material_drops SET ready_at = ? WHERE id = ? AND ready_at IS NULL').bind(nowIso(), d.id).run();
        return json({ ok: true });
      }
      if (am[2] == null && method === 'DELETE') {
        if (d.applied_at) throw new HttpError(409, 'That upload has already arrived on the player’s device.');
        await deleteDropBytes(env, d.id);
        await env.DB.prepare('DELETE FROM material_drops WHERE id = ?').bind(d.id).run();
        return json({ ok: true });
      }
    }
    const gm = /^\/api\/admin\/grants\/([^/]+)$/.exec(path);
    if (gm && method === 'DELETE') {
      await env.DB.prepare('DELETE FROM grants WHERE id = ? AND applied_at IS NULL').bind(decodeURIComponent(gm[1])).run();
      return json({ ok: true });
    }
  }

  throw new HttpError(404, 'Not found.');
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith('/api/')) {
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return new Response('Not found', { status: 404 });
  }
  try {
    return await route(req, env, url);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    // Never echo internals or request content.
    console.error('pokermans api error', (e as Error)?.name ?? 'Error');
    return json({ error: 'Something went wrong on the server. Your game is still saved on this device.' }, 500);
  }
}

/**
 * Alert players about gifts that have become available and haven't been alerted yet:
 * one alert per player per run, however many gifts. Runs right after an immediate
 * gift and on the cron schedule (for scheduled gifts). Never throws.
 */
export async function notifyDueGifts(env: Env, onlyPlayer?: string): Promise<{ players: number; sent: number }> {
  const now = nowIso();
  const where = 'applied_at IS NULL AND notified_at IS NULL AND (available_at IS NULL OR available_at <= ?)';
  try {
    const due = onlyPlayer
      ? await env.DB.prepare(`SELECT DISTINCT player_id AS p FROM grants WHERE ${where} AND player_id = ?`).bind(now, onlyPlayer).all<{ p: string }>()
      : await env.DB.prepare(`SELECT DISTINCT player_id AS p FROM grants WHERE ${where} LIMIT 500`).bind(now).all<{ p: string }>();
    const k = parseVapidKey(env.VAPID_KEY);
    let sent = 0;
    for (const { p } of due.results) {
      if (k) {
        const subs = await env.DB.prepare('SELECT endpoint FROM push_subs WHERE player_id = ?').bind(p).all<{ endpoint: string }>();
        for (const { endpoint } of subs.results) {
          const r = await sendPush(k, endpoint, PUSH_SUBJECT, env.PUSH_FETCH ?? fetch);
          if (r === 'gone') await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(endpoint).run();
          else if (r === 'ok') { sent++; await env.DB.prepare('UPDATE push_subs SET last_ok_at = ? WHERE endpoint = ?').bind(now, endpoint).run(); }
        }
      }
      // Marked even without devices, so turning alerts on later doesn't replay old gifts.
      await env.DB.prepare(`UPDATE grants SET notified_at = ? WHERE player_id = ? AND ${where}`).bind(now, p, now).run();
    }
    return { players: due.results.length, sent };
  } catch {
    console.error('pokermans gift alerts failed');
    return { players: 0, sent: 0 };
  }
}

export default {
  fetch: handle,
  /** Cron (wrangler.jsonc "triggers"): alerts for scheduled gifts that just became available. */
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(notifyDueGifts(env));
  },
};
