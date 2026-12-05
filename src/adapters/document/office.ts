/**
 * PowerPoint (PPTX) and Word (DOCX) files, read on this device. Both are zip files
 * of XML; the browser's own DecompressionStream unzips them, so there's no extra
 * library and nothing is uploaded.
 *
 * - PPTX: one page per slide, in the deck's order: the slide's text, then its speaker
 *   notes. A slide with almost no text (a photo of a textbook page, a diagram) keeps
 *   its largest picture as the page image, so "Read text from photos" can read it.
 * - DOCX: the document's text, split into pages at page breaks, or about every
 *   3,000 characters at a paragraph end.
 */

export interface OfficePage { index: number; text: string; image: Blob | null; label: string }

// ---------- zip ----------

interface ZipEntry { name: string; method: number; compSize: number; offset: number }

export async function readZip(data: ArrayBuffer): Promise<Map<string, () => Promise<Uint8Array>>> {
  const v = new DataView(data);
  let eocd = -1;
  for (let i = data.byteLength - 22; i >= Math.max(0, data.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('damaged zip file');
    const method = v.getUint16(p + 10, true);
    const compSize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const offset = v.getUint32(p + 42, true);
    entries.push({ name: dec.decode(new Uint8Array(data, p + 46, nameLen)), method, compSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const out = new Map<string, () => Promise<Uint8Array>>();
  for (const e of entries) {
    out.set(e.name, async () => {
      const lh = e.offset;
      const start = lh + 30 + v.getUint16(lh + 26, true) + v.getUint16(lh + 28, true);
      const raw = new Uint8Array(data, start, e.compSize);
      if (e.method === 0) return raw.slice();
      if (e.method !== 8) throw new Error(`unsupported zip compression (${e.method})`);
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    });
  }
  return out;
}

async function text(zip: Map<string, () => Promise<Uint8Array>>, name: string): Promise<string | null> {
  const f = zip.get(name);
  return f ? new TextDecoder().decode(await f()) : null;
}

// ---------- xml helpers (regex: these files are machine-written and regular) ----------

export function decodeXml(s: string): string {
  return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => {
    const l = e.toLowerCase();
    if (l === 'lt') return '<';
    if (l === 'gt') return '>';
    if (l === 'amp') return '&';
    if (l === 'quot') return '"';
    if (l === 'apos') return "'";
    return String.fromCodePoint(l.startsWith('#x') ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10));
  });
}

/** Paragraph texts from DrawingML (<a:p> … <a:t>). */
function drawingParagraphs(xml: string): string[] {
  const out: string[] = [];
  for (const p of xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? []) {
    const t = (p.match(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g) ?? [])
      .map((m) => (m.startsWith('<a:br') ? '\n' : decodeXml(m.replace(/^<a:t(?:\s[^>]*)?>|<\/a:t>$/g, ''))))
      .join('');
    if (t.trim()) out.push(t.trim());
  }
  return out;
}

function rels(xml: string | null): { id: string; type: string; target: string }[] {
  if (!xml) return [];
  return (xml.match(/<Relationship\b[^>]*>/g) ?? []).map((r) => ({
    id: /\bId="([^"]+)"/.exec(r)?.[1] ?? '',
    type: /\bType="([^"]+)"/.exec(r)?.[1] ?? '',
    target: /\bTarget="([^"]+)"/.exec(r)?.[1] ?? '',
  }));
}

/** Resolve a relationship target ("../media/image1.png") against the part's folder. */
function resolve(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };

// ---------- pptx ----------

export async function readPptx(data: ArrayBuffer): Promise<OfficePage[]> {
  const zip = await readZip(data);
  const pres = await text(zip, 'ppt/presentation.xml');
  if (!pres) throw new Error('this PowerPoint file has no slides');
  const presRels = rels(await text(zip, 'ppt/_rels/presentation.xml.rels'));
  const ids = [...pres.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map((m) => m[1]);
  let slidePaths = ids.map((id) => presRels.find((r) => r.id === id)).filter(Boolean).map((r) => resolve('ppt/presentation.xml', r!.target));
  if (!slidePaths.length) {
    slidePaths = [...zip.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => Number(/\d+/.exec(a.slice(11))![0]) - Number(/\d+/.exec(b.slice(11))![0]));
  }
  const out: OfficePage[] = [];
  for (const [i, path] of slidePaths.entries()) {
    const xml = await text(zip, path);
    if (!xml) continue;
    const relPath = path.replace(/([^/]+)$/, '_rels/$1.rels');
    const slideRels = rels(await text(zip, relPath));
    const body = drawingParagraphs(xml);
    const notesRel = slideRels.find((r) => r.type.endsWith('/notesSlide'));
    let notes: string[] = [];
    if (notesRel) {
      const nx = await text(zip, resolve(path, notesRel.target));
      // Leave out the slide-number placeholder that notes pages carry.
      if (nx) notes = drawingParagraphs(nx.replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*?type="sldNum"[\s\S]*?<\/p:sp>/g, '')).filter((t) => !/^\d+$/.test(t));
    }
    const pageText = [body.join('\n'), notes.length ? `Notes: ${notes.join('\n')}` : ''].filter(Boolean).join('\n\n');
    let image: Blob | null = null;
    if (body.join(' ').length < 80) {
      let best: { bytes: Uint8Array; mime: string } | null = null;
      for (const r of slideRels.filter((x) => x.type.endsWith('/image'))) {
        const target = resolve(path, r.target);
        const mime = IMAGE_TYPES[target.split('.').pop()!.toLowerCase()];
        const f = zip.get(target);
        if (!mime || !f) continue;
        const bytes = await f();
        if (!best || bytes.length > best.bytes.length) best = { bytes, mime };
      }
      if (best) image = new Blob([best.bytes.slice()], { type: best.mime });
    }
    out.push({ index: i + 1, text: pageText, image, label: `slide ${i + 1}` });
  }
  return out;
}

// ---------- docx ----------

const DOCX_PAGE_CHARS = 3000;

export async function readDocx(data: ArrayBuffer): Promise<OfficePage[]> {
  const zip = await readZip(data);
  const xml = await text(zip, 'word/document.xml');
  if (!xml) throw new Error('this Word file has no document text');
  const BREAK = '\u000c';
  const paras: string[] = [];
  for (const p of xml.match(/<w:p\b[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g) ?? []) {
    let t = '';
    for (const m of p.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>|<w:tab\/>|<w:br\b[^>]*\/>|<w:lastRenderedPageBreak\/>/g) ?? []) {
      if (m.startsWith('<w:tab')) t += '\t';
      else if (m.startsWith('<w:br')) t += /w:type="page"/.test(m) ? BREAK : '\n';
      else if (m.startsWith('<w:lastRendered')) t += BREAK;
      else t += decodeXml(m.replace(/^<w:t(?:\s[^>]*)?>|<\/w:t>$/g, ''));
    }
    // A list item or heading keeps its own line.
    paras.push(t);
  }
  const pages: string[] = [];
  let cur = '';
  const flush = () => { if (cur.trim()) pages.push(cur.trim()); cur = ''; };
  for (const para of paras) {
    const pieces = para.split(BREAK);
    pieces.forEach((piece, k) => {
      if (k > 0) flush();
      if (cur.length + piece.length > DOCX_PAGE_CHARS && cur.trim()) flush();
      cur += piece.trim() ? `${piece.trim()}\n` : '';
    });
  }
  flush();
  return pages.map((t, i) => ({ index: i + 1, text: t, image: null, label: `part ${i + 1}` }));
}

/** pptx / docx / other zip, from the zip's own parts. */
export async function officeKind(data: ArrayBuffer): Promise<'pptx' | 'docx' | null> {
  try {
    const zip = await readZip(data);
    if (zip.has('ppt/presentation.xml')) return 'pptx';
    if (zip.has('word/document.xml')) return 'docx';
  } catch { /* not a zip */ }
  return null;
}
