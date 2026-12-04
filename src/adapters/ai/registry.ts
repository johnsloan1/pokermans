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
  { id: 'server', label: 'Real AI provider (server-side)', implemented: false, local: false, note: 'Not configured. Needs the owner to choose a provider, set a cost limit and approve sending material off-device.' },
];

export function getProvider(id: string): AiProvider | null {
  return id === 'mock' ? mockProvider : null;
}

export async function providerStatus(id: string): Promise<ProviderStatus> {
  const p = getProvider(id);
  if (!p) return { ready: false, message: 'Not configured.' };
  return p.status();
}
