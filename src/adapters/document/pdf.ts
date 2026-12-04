// Browser-only PDF handling via pdf.js. Runs on this device; nothing is uploaded.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfPageOut { index: number; text: string; image: Blob | null; printedPage?: string }

/** Extract embedded text and a page image for each page. */
export async function readPdf(data: ArrayBuffer, onProgress?: (done: number, total: number) => void, maxPages = 200): Promise<PdfPageOut[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const total = Math.min(doc.numPages, maxPages);
  const out: PdfPageOut[] = [];
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const text = tc.items.map((it: any) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+/g, ' ').trim();
    let image: Blob | null = null;
    try {
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport } as any).promise;
      image = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    } catch { image = null; }
    out.push({ index: i, text, image });
    onProgress?.(i, total);
  }
  return out;
}
