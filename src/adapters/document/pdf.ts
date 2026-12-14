// Browser-only PDF handling via pdf.js. Runs on this device; nothing is uploaded.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfPageOut { index: number; text: string; image: Blob | null; printedPage?: string; /** Share of the page covered by pictures (not counting a full-page background). */ pictureShare?: number }

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** Adds up the area of the pictures drawn on a page, following the drawing commands. */
async function pictureShare(page: pdfjs.PDFPageProxy): Promise<number> {
  const O = pdfjs.OPS;
  const [x0, y0, x1, y1] = page.view;
  const area = Math.abs((x1 - x0) * (y1 - y0)) || 1;
  const { fnArray, argsArray } = await page.getOperatorList();
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  let sum = 0;
  fnArray.forEach((fn, i) => {
    const a = argsArray[i];
    if (fn === O.save) stack.push(m);
    else if (fn === O.restore) m = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === O.transform) m = mul(m, a as M);
    else if (fn === O.paintFormXObjectBegin) { stack.push(m); if (a?.[0]) m = mul(m, a[0] as M); }
    else if (fn === O.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject) {
      const share = Math.abs(m[0] * m[3] - m[1] * m[2]) / area;
      if (share < 0.95) sum += share;
    }
  });
  return sum;
}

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
    const share = await pictureShare(page).catch(() => 0);
    out.push({ index: i, text, image, pictureShare: share });
    onProgress?.(i, total);
  }
  return out;
}
