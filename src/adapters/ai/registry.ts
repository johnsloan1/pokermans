import type { AiProvider, ProviderStatus } from './provider';
import { mockProvider } from './mock';

/**
 * Providers the app knows about. Only the mock is implemented. A real provider
 * must be added as a server-side adapter (see README "Real AI provider") and is
 * listed here as unavailable so the UI can say so honestly.
 */
export interface ProviderListing { id: string; label: string; implemented: boolean; local: boolean; note: string }

export const PROVIDER_LISTINGS: ProviderListing[] = [
  { id: 'mock', label: 'Mock generator (not AI)', implemented: true, local: true, note: mockProvider.capabilities.note },
  { id: 'device-reader', label: 'Photo reader on this device (not AI)', implemented: true, local: true, note: 'Reads printed text from page photos. Free; the photo never leaves the device. Weak on handwriting.' },
  { id: 'claude-reader', label: 'Claude photo reader (AI)', implemented: true, local: false, note: 'Reads page photos, including handwriting, on the PokerMans server using Claude by Anthropic. Only the photo is sent, only after you agree, within a monthly spending limit set by the owner. Signed-in players only.' },
  { id: 'server', label: 'AI question writer', implemented: false, local: false, note: 'Not set up. Questions are drafted by the mock generator above.' },
];

export function getProvider(id: string): AiProvider | null {
  return id === 'mock' ? mockProvider : null;
}

export async function providerStatus(id: string): Promise<ProviderStatus> {
  const p = getProvider(id);
  if (!p) return { ready: false, message: 'Not configured.' };
  return p.status();
}
