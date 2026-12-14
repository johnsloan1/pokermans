import { sha256Hex } from './hash';
import { sniffKind, splitTextPages, SUPPORTED, MAX_FILE_BYTES } from './files';

/** One page read from an uploaded file, before it's saved. */
export interface ReadPage {
  kind: 'image' | 'text' | 'pdf' | 'doc';
  name: string;
  blob?: Blob;
  text: string;
  warnings: string[];
  checksum: string;
  /** Some text, but a large picture as well: worth reading the picture too. */
  mixed?: boolean;
}

/** A page where a picture takes up a good part and the text is short: a table or diagram the text leaves out. */
export const isMixed = (text: string, pictureShare: number): boolean => text.trim().length >= 40 && text.trim().length < 700 && pictureShare >= 0.3;

export interface ReadResult { pages: ReadPage[]; originals: { blob: Blob; name: string }[]; errors: string[] }

export async function imagePage(file: Blob, name: string): Promise<ReadPage> {
  const { imageWarnings } = await import('./image');
  return { kind: 'image', name, blob: file, text: '', warnings: await imageWarnings(file), checksum: await sha256Hex(await file.arrayBuffer()) };
}

/**
 * Turns chosen files (photos, PDFs, slide decks, Word documents, text) into pages,
 * all on this device. Files that can't be used come back as plain-language errors.
 */
export async function readFiles(files: File[], onBusy: (msg: string) => void = () => {}): Promise<ReadResult> {
  const errors: string[] = [];
  const pages: ReadPage[] = [];
  const originals: { blob: Blob; name: string }[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) { errors.push(`${f.name}: larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`); continue; }
    const kind = await sniffKind(f);
    try {
      if (kind === 'pdf') {
        onBusy(`Reading ${f.name}…`);
        const { readPdf } = await import('./pdf');
        const out = await readPdf(await f.arrayBuffer(), (d, t) => onBusy(`Reading ${f.name}: page ${d} of ${t}`));
        const fileSum = await sha256Hex(await f.arrayBuffer());
        for (const p of out) {
          const warnings = p.text.trim().length < 40 ? ['No embedded text on this page (probably scanned). After saving, use “Read text from photos” or type the text.'] : [];
          pages.push({ kind: 'pdf', name: `${f.name} p${p.index}`, blob: p.image ?? undefined, text: p.text, warnings, checksum: await sha256Hex(`${fileSum}:${p.index}`), mixed: isMixed(p.text, p.pictureShare ?? 0) || undefined });
        }
        originals.push({ blob: f, name: f.name });
      } else if (kind === 'jpeg' || kind === 'png' || kind === 'webp') {
        pages.push(await imagePage(f, f.name));
        originals.push({ blob: f, name: f.name });
      } else if (kind === 'heic') {
        onBusy(`Converting ${f.name}…`);
        const { heicToJpeg } = await import('./heic');
        const jpeg = await heicToJpeg(f);
        const name = f.name.replace(/\.(heic|heif)$/i, '.jpg');
        pages.push(await imagePage(jpeg, name));
        originals.push({ blob: jpeg, name });
      } else if (kind === 'zip') {
        onBusy(`Reading ${f.name}…`);
        const { officeKind, readPptx, readDocx } = await import('./office');
        const buf = await f.arrayBuffer();
        const ok = await officeKind(buf);
        if (!ok) { errors.push(`${f.name}: a zip file that isn't a slide deck or Word document. ${SUPPORTED.note}`); continue; }
        const out = ok === 'pptx' ? await readPptx(buf) : await readDocx(buf);
        if (!out.length) { errors.push(`${f.name}: no slides or text found.`); continue; }
        const fileSum = await sha256Hex(buf);
        for (const p of out) {
          const warnings = p.text.trim().length < 40 && !p.image ? [`Almost no text on this ${ok === 'pptx' ? 'slide' : 'part'}.`] : p.image && p.text.trim().length < 40 ? ['This slide is mostly a picture. After saving, “Read text from photos” reads it.'] : [];
          pages.push({ kind: 'doc', name: `${f.name} ${p.label}`, blob: p.image ?? undefined, text: p.text, warnings, checksum: await sha256Hex(`${fileSum}:${p.index}`) });
        }
        originals.push({ blob: f, name: f.name });
      } else if (kind === 'text') {
        const all = (await f.text()).trim();
        if (!all) { errors.push(`${f.name}: the file is empty.`); continue; }
        const parts = splitTextPages(all);
        for (const [i, t] of parts.entries()) pages.push({ kind: 'text', name: parts.length > 1 ? `${f.name} part ${i + 1}` : f.name, text: t, warnings: [], checksum: await sha256Hex(t) });
        originals.push({ blob: f, name: f.name });
      } else if (kind === 'old-office') {
        errors.push(`${f.name}: an older PowerPoint or Word file (.ppt or .doc). Open it and save it as PPTX, DOCX or PDF, then add that.`);
      } else {
        errors.push(`${f.name}: unsupported file type. ${SUPPORTED.note}`);
      }
    } catch (e) {
      errors.push(`${f.name}: could not be read (${(e as Error).message}).`);
    }
  }
  return { pages, originals, errors };
}

/** What every file picker in the game accepts. */
export const ACCEPT_FILES = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.heic,.heif,.pptx,.docx,.txt,.md,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown';
