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
  /** Set once real (released) prize cards exist; on first load after that, demo mode is switched off once. */
  realPrizesSince?: string;
  feedbackDefault: 'immediate' | 'end';
  /** Provider id -> ISO time consent given. Mock provider is local and needs none. */
  aiConsent: Record<string, string>;
  aiProvider: string;
  introDismissed: boolean;
  suggestionsDismissedOn?: string;
  /** When the player's first quick upload was made (the welcome flow). */
  firstUploadAt?: string;
  /** The "add units and test dates" nudge was dismissed. */
  datesPromptDismissed?: boolean;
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
  demoMode: false,
  realPrizesSince: '2026-12-05',
  feedbackDefault: 'immediate',
  aiConsent: {},
  aiProvider: 'mock',
  introDismissed: false,
};
