/** What this build actually supports. Shown to the learner; nothing fails silently. */
export const SUPPORTED = {
  images: ['image/jpeg', 'image/png', 'image/webp'],
  pdf: ['application/pdf'],
  note: 'Supported now: JPG, PNG, WebP photos; PDF (text PDFs are read on this device; scanned/image-only PDF pages need text typed in or a real vision provider); pasted text. Not yet: HEIC, DOCX, PPTX.',
};

export const MAX_FILE_BYTES = 40 * 1024 * 1024;

/** Sniff type from content, not just the file name. */
export async function sniffKind(file: Blob): Promise<'pdf' | 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown'> {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 5) === '%PDF-') return 'pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /heic|heix|mif1|hevc/.test(ascii(8, 12))) return 'heic';
  return 'unknown';
}
