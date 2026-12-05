import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { officeKind, readDocx, readPptx } from '../src/adapters/document/office';
import { sniffKind, splitTextPages } from '../src/adapters/document/files';

const buf = (name: string) => { const b = readFileSync(new URL(`./fixtures/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('slide decks and Word files', () => {
  it('recognizes them from their contents', async () => {
    expect(await sniffKind(new Blob([buf('sample-deck.pptx')]))).toBe('zip');
    expect(await officeKind(buf('sample-deck.pptx'))).toBe('pptx');
    expect(await officeKind(buf('sample-notes.docx'))).toBe('docx');
    expect(await officeKind(new TextEncoder().encode('hello').buffer as ArrayBuffer)).toBeNull();
    expect(await sniffKind(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])]))).toBe('old-office');
    expect(await sniffKind(Object.assign(new Blob(['Some notes']), { name: 'notes.txt' }))).toBe('text');
  });
  it('a deck gives one page per slide, in the deck\'s order, with speaker notes', async () => {
    const pages = await readPptx(buf('sample-deck.pptx'));
    expect(pages.map((p) => p.label)).toEqual(['slide 1', 'slide 2', 'slide 3']);
    expect(pages[0].text).toBe('The Water Cycle\nEvaporation turns water into vapor & rises\n\nNotes: Condensation forms clouds.');
    expect(pages[1].text).toContain('Rain, snow, sleet and hail');
    expect(pages[0].image).toBeNull();
  });
  it('a slide that is mostly a picture keeps its largest picture for reading', async () => {
    const pages = await readPptx(buf('sample-deck.pptx'));
    expect(pages[2].text).toBe('Diagram');
    expect(pages[2].image?.type).toBe('image/png');
    const head = new DataView(await pages[2].image!.arrayBuffer());
    expect(head.getUint32(16)).toBe(40); // the 40×30 picture, not the 2×2 one
  });
  it('a Word document is split at page breaks, keeping its text', async () => {
    const pages = await readDocx(buf('sample-notes.docx'));
    expect(pages).toHaveLength(2);
    expect(pages[0].text).toBe('Chapter 1: Cells\nA cell is the smallest unit of life.\tCells have a membrane.');
    expect(pages[1].text).toBe('Chapter 2: Mitosis <cell division>\nMitosis makes two identical cells.');
  });
  it('long text files are split into pages at paragraph ends', () => {
    const para = 'word '.repeat(200).trim();
    const parts = splitTextPages(Array(8).fill(para).join('\n\n'), 3000);
    expect(parts.length).toBe(4);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(3100);
    expect(parts.join('\n\n')).toBe(Array(8).fill(para).join('\n\n'));
  });
});
