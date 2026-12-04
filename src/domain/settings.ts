export interface Settings {
  id: 'settings';
  schemaVersion: 1;
  reducedMotion: 'system' | 'on' | 'off';
  soundOn: boolean;
  volume: number;
  textScale: number;
  highContrast: boolean;
  plainStudy: boolean;
  hideRewards: boolean;
  showUnownedArt: boolean;
  hostChatter: boolean;
  demoMode: boolean;
  feedbackDefault: 'immediate' | 'end';
  /** Provider id -> ISO time consent given. Mock provider is local and needs none. */
  aiConsent: Record<string, string>;
  aiProvider: string;
  introDismissed: boolean;
  suggestionsDismissedOn?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  schemaVersion: 1,
  reducedMotion: 'system',
  soundOn: false,
  volume: 0.4,
  textScale: 1,
  highContrast: false,
  plainStudy: false,
  hideRewards: false,
  showUnownedArt: true,
  hostChatter: true,
  demoMode: true,
  feedbackDefault: 'immediate',
  aiConsent: {},
  aiProvider: 'mock',
  introDismissed: false,
};
