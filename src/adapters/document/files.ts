/** What this build actually supports. Shown to the learner; nothing fails silently. */
export const SUPPORTED = {
  images: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  pdf: ['application/pdf'],
  note: 'Supported: photos (JPG, PNG, WebP, and iPhone HEIC, which is converted to JPG on this device), PDFs and pasted text. Text in photos and scanned PDF pages is read after saving, with “Read text from photos”. Not yet: Word (DOCX) or PowerPoint (PPTX) files.',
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
  if (ascii(4, 8) === 'ftyp' && /heic|heix|heif|mif1|msf1|hevc|hevx/.test(ascii(8, 12))) return 'heic';
  return 'unknown';
}
