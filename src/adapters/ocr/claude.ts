import { ApiError, call, callJson, type Api } from '../sync/api';

/**
 * Reads a page photo with Claude through the PokerMans server. The browser never
 * holds an API key. Only the page image is sent (downscaled JPEG), nothing else.
 */
export const CLAUDE_READER_ID = 'claude-reader';

export type ClaudeStatus = { available: true; model: string } | { available: false; reason: string; message: string };

export async function claudeStatus(api: Api): Promise<ClaudeStatus> {
  try {
    return await callJson<ClaudeStatus>(api, 'GET', '/api/ai/status');
  } catch (e) {
    const msg = e instanceof ApiError && e.status === 0 ? "Can't reach the server (offline?)." : 'Claude reading needs you to be signed in on the PokerMans website.';
    return { available: false, reason: 'unreachable', message: msg };
  }
}

export interface ClaudeReadResult { text: string; readability: 'clear' | 'partly' | 'unreadable'; note: string }

export async function readWithClaude(api: Api, image: Blob): Promise<ClaudeReadResult> {
  const jpeg = await shrink(image);
  const res = await call(api, 'POST', '/api/ai/read-page', { body: jpeg, headers: { 'content-type': 'image/jpeg' } });
  const data = await res.json().catch(() => ({} as Record<string, unknown>));
  if (!res.ok) throw new ApiError(res.status, String((data as { error?: string }).error ?? `Claude couldn't read this page (${res.status}).`));
  return data as ClaudeReadResult;
}

/** A page picture as base64 JPEG, to send along with the page's text. */
export async function pictureBase64(image: Blob): Promise<string> {
  const bytes = new Uint8Array(await (await shrink(image)).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Long side 1568 px is the largest size Claude uses without scaling down itself. */
async function shrink(image: Blob, maxSide = 1568): Promise<Blob> {
  const bmp = await createImageBitmap(image);
  try {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not prepare image'))), 'image/jpeg', 0.85));
  } finally { bmp.close(); }
}
