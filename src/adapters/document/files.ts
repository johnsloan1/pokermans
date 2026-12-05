/** What this build actually supports. Shown to the learner; nothing fails silently. */
export const SUPPORTED = {
  images: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  pdf: ['application/pdf'],
  office: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  text: ['text/plain', 'text/markdown'],
  note: 'Supported: photos of textbooks, notes or worksheets (JPG, PNG, WebP, and iPhone HEIC), PDFs, slide decks (PowerPoint PPTX; from Google Slides or Keynote, download or export as PPTX or PDF), Word documents (DOCX; from Google Docs or Pages, download as DOCX or PDF), text files and pasted text. Older .ppt and .doc files: save them as PPTX, DOCX or PDF first.',
};

export const MAX_FILE_BYTES = 40 * 1024 * 1024;

/** Sniff type from content, not just the file name. */
export async function sniffKind(file: Blob & { name?: string }): Promise<'pdf' | 'jpeg' | 'png' | 'webp' | 'heic' | 'zip' | 'text' | 'old-office' | 'unknown'> {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 5) === '%PDF-') return 'pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /heic|heix|heif|mif1|msf1|hevc|hevx/.test(ascii(8, 12))) return 'heic';
  if (ascii(0, 4) === 'PK\u0003\u0004') return 'zip';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'old-office';
  if (/\.(txt|md|markdown|text)$/i.test(file.name ?? '') || /^text\//.test(file.type)) {
    const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
    if (!head.includes(0)) return 'text';
  }
  return 'unknown';
}

/** Split a long text file into pages of about `size` characters at paragraph ends. */
export function splitTextPages(text: string, size = 3000): string[] {
  const out: string[] = [];
  let cur = '';
  for (const para of text.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    if (cur && cur.length + para.length > size) { out.push(cur.trim()); cur = ''; }
    cur += `${para}\n\n`;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
