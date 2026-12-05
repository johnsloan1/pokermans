import type { AiProvider, ProviderStatus } from './provider';
import { mockProvider } from './mock';

/**
 * Providers the app knows about. The mock runs in the browser; the Claude
 * reader and writer run on the PokerMans server (src/adapters/ocr/claude.ts,
 * src/adapters/ai/claude.ts) and need the player's consent.
 */
export interface ProviderListing { id: string; label: string; implemented: boolean; local: boolean; note: string }

export const PROVIDER_LISTINGS: ProviderListing[] = [
  { id: 'mock', label: 'Mock generator (not AI)', implemented: true, local: true, note: mockProvider.capabilities.note },
  { id: 'device-reader', label: 'Photo reader on this device (not AI)', implemented: true, local: true, note: 'Reads printed text from page photos. Free; the photo never leaves the device. Weak on handwriting.' },
  { id: 'claude-reader', label: 'Claude photo reader (AI)', implemented: true, local: false, note: 'Reads page photos, including handwriting, on the PokerMans server using Claude by Anthropic. Only the photo is sent, only after you agree, within a monthly spending limit set by the owner. Signed-in players only.' },
  { id: 'claude-writer', label: 'Claude question writer (AI)', implemented: true, local: false, note: 'Writes practice questions from your pages on the PokerMans server using Claude by Anthropic. Only the page text and unit name are sent, only after you agree, within the monthly spending limit. Signed-in players only.' },
];

export function getProvider(id: string): AiProvider | null {
  return id === 'mock' ? mockProvider : null;
}

export async function providerStatus(id: string): Promise<ProviderStatus> {
  const p = getProvider(id);
  if (!p) return { ready: false, message: 'Not configured.' };
  return p.status();
}
