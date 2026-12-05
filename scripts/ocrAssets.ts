import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Copies the on-device text reader (Tesseract) into public/ocr so the site serves
 * it itself. Nothing is fetched from a CDN at run time, and the photo never leaves
 * the device when it's read this way. public/ocr is generated (gitignored).
 */
export const OCR_FILES: [from: string, to: string][] = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // LSTM-only cores (the variant used for OEM 1). The browser picks one by CPU features.
  ['node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  // English, "best_int" model: more accurate than "fast", still small (≈3 MB).
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];

export function copyOcrAssets(root: string): void {
  const out = join(root, 'public', 'ocr');
  mkdirSync(out, { recursive: true });
  for (const [from, to] of OCR_FILES) {
    const src = join(root, from), dst = join(out, to);
    if (!existsSync(src)) throw new Error(`On-device reader file missing: ${from}. Run npm install.`);
    if (existsSync(dst) && statSync(dst).size === statSync(src).size) continue;
    copyFileSync(src, dst);
  }
}

export function ocrAssetsPlugin(): Plugin {
  return { name: 'pokermans-ocr-assets', buildStart() { copyOcrAssets(process.cwd()); } };
}
