import type Tesseract from 'tesseract.js';

/**
 * Reads printed text from a page photo entirely on this device (Tesseract, English).
 * The reader files are served by this site itself (see scripts/ocrAssets.ts); the
 * photo is never uploaded. Works best on clear, flat, well-lit printed pages; it
 * struggles with handwriting, angled shots and glare.
 */
let workerPromise: Promise<Tesseract.Worker> | null = null;
let onProgress: ((p: number) => void) | null = null;

function base(): string {
  const b = import.meta.env.BASE_URL ?? '/';
  return new URL(`${b.replace(/\/?$/, '/')}ocr/`, location.href).href;
}

async function worker(): Promise<Tesseract.Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker, OEM } = await import('tesseract.js');
      const dir = base();
      return createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: `${dir}worker.min.js`,
        corePath: dir,
        langPath: dir.replace(/\/$/, ''),
        gzip: true,
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') onProgress?.(m.progress); },
      });
    })();
    workerPromise.catch(() => { workerPromise = null; });
  }
  return workerPromise;
}

export interface DeviceReadResult { text: string; confidence: number; warnings: string[] }

export async function readOnDevice(image: Blob, progress?: (fraction: number) => void): Promise<DeviceReadResult> {
  const w = await worker();
  onProgress = progress ?? null;
  try {
    const prepared = await prepare(image);
    const { data } = await w.recognize(prepared);
    const text = data.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const confidence = Math.max(0, Math.min(1, (data.confidence ?? 0) / 100));
    const warnings: string[] = [];
    if (!text) warnings.push('No text was found. If the page has handwriting or the photo is blurry, try Claude or type the text.');
    else if (confidence < 0.6) warnings.push('The on-device reader was unsure about a lot of this page. Check the text carefully, or try Claude.');
    return { text, confidence, warnings };
  } finally { onProgress = null; }
}

/** Greyscale and scale to a size the reader handles well (long side ≈ 2000 px). */
async function prepare(image: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(image);
  try {
    const scale = Math.min(2, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d')!;
    ctx.filter = 'grayscale(1) contrast(1.2)';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not prepare image'))), 'image/png'));
  } finally { bmp.close(); }
}
