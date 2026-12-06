import { browserApi } from './sync/api';
import { readWithClaude } from './ocr/claude';
import type { PageReader } from './autoBuild';

/** Reads a page photo on this device (Tesseract). Nothing is sent anywhere. */
export const deviceReader: PageReader = async (image, onProgress) => {
  const { readOnDevice } = await import('./ocr/device');
  const r = await readOnDevice(image, onProgress);
  return { text: r.text, origin: 'ocr', confidence: r.confidence, warnings: r.warnings };
};

/** Reads a page photo with Claude, through the PokerMans server (the key never reaches the browser). */
export const claudeReader: PageReader = async (image) => {
  const r = await readWithClaude(browserApi(), image);
  const confidence = r.readability === 'clear' ? 0.95 : r.readability === 'partly' ? 0.7 : 0.2;
  const warnings = [r.note, r.readability === 'unreadable' ? 'Claude could not read most of this page. Retake the photo closer and in good light.' : ''].filter(Boolean);
  return { text: r.text, origin: 'ai', confidence, warnings };
};
