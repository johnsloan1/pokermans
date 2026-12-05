import { useEffect, useRef, useState } from 'react';
import { useApp, useData } from '../../app/store';
import { navigate } from '../../app/router';
import { loadStudy, sourcesForUnit } from '../../adapters/storage/queries';
import * as repo from '../../adapters/storage/repo';
import { createSource, appendPages, findSourceByChecksum, type NewPage } from '../../adapters/ingest';
import { sha256Hex } from '../../adapters/document/hash';
import { sniffKind, splitTextPages, SUPPORTED, MAX_FILE_BYTES } from '../../adapters/document/files';
import { HostLine } from '../../components/Host';
import { Confirm } from '../../components/ui';
import type { Source } from '../../domain/sources/types';

interface PageItem {
  key: string;
  kind: 'image' | 'text' | 'pdf' | 'doc';
  name: string;
  blob?: Blob;
  url?: string;
  text: string;
  rotation: 0 | 90 | 180 | 270;
  warnings: string[];
  checksum: string;
}

let keySeq = 0;

export function ImportPage({ query }: { query: URLSearchParams }) {
  const { db, refresh, toast, account } = useApp();
  const study = useData(loadStudy);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [originals, setOriginals] = useState<{ blob: Blob; name: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [paste, setPaste] = useState('');
  const [unitId, setUnitId] = useState(query.get('unit') ?? '');
  const [subjectId, setSubjectId] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [examDate, setExamDate] = useState('');
  const [title, setTitle] = useState('');
  const [teacher, setTeacher] = useState('');
  const [appendTo, setAppendTo] = useState('');
  const [unitSources, setUnitSources] = useState<Source[]>([]);
  const [dupe, setDupe] = useState<Source | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const retakeRef = useRef<HTMLInputElement>(null);
  const [retakeKey, setRetakeKey] = useState<string | null>(null);

  useEffect(() => { if (unitId) sourcesForUnit(db, unitId).then(setUnitSources); else setUnitSources([]); }, [db, unitId]);
  useEffect(() => () => pages.forEach((p) => p.url && URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function imageItem(file: Blob, name: string): Promise<PageItem> {
    const { imageWarnings } = await import('../../adapters/document/image');
    return { key: `k${++keySeq}`, kind: 'image', name, blob: file, url: URL.createObjectURL(file), text: '', rotation: 0, warnings: await imageWarnings(file), checksum: await sha256Hex(await file.arrayBuffer()) };
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const errs: string[] = [];
    const added: PageItem[] = [];
    const orig: { blob: Blob; name: string }[] = [];
    for (const f of Array.from(files)) {
      if (f.size > MAX_FILE_BYTES) { errs.push(`${f.name}: larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`); continue; }
      const kind = await sniffKind(f);
      try {
        if (kind === 'pdf') {
          setBusy(`Reading ${f.name}…`);
          const { readPdf } = await import('../../adapters/document/pdf');
          const out = await readPdf(await f.arrayBuffer(), (d, t) => setBusy(`Reading ${f.name}: page ${d} of ${t}`));
          for (const p of out) {
            const warnings = p.text.trim().length < 40 ? ['No embedded text on this page (probably scanned). After saving, use “Read text from photos” or type the text.'] : [];
            added.push({ key: `k${++keySeq}`, kind: 'pdf', name: `${f.name} p${p.index}`, blob: p.image ?? undefined, url: p.image ? URL.createObjectURL(p.image) : undefined, text: p.text, rotation: 0, warnings, checksum: await sha256Hex(`${await sha256Hex(await f.arrayBuffer())}:${p.index}`) });
          }
          orig.push({ blob: f, name: f.name });
        } else if (kind === 'jpeg' || kind === 'png' || kind === 'webp') {
          added.push(await imageItem(f, f.name));
          orig.push({ blob: f, name: f.name });
        } else if (kind === 'heic') {
          setBusy(`Converting ${f.name}…`);
          const { heicToJpeg } = await import('../../adapters/document/heic');
          const jpeg = await heicToJpeg(f);
          const name = f.name.replace(/\.(heic|heif)$/i, '.jpg');
          added.push(await imageItem(jpeg, name));
          orig.push({ blob: jpeg, name });
        } else if (kind === 'zip') {
          setBusy(`Reading ${f.name}…`);
          const { officeKind, readPptx, readDocx } = await import('../../adapters/document/office');
          const buf = await f.arrayBuffer();
          const ok = await officeKind(buf);
          if (!ok) { errs.push(`${f.name}: a zip file that isn't a slide deck or Word document. ${SUPPORTED.note}`); continue; }
          const out = ok === 'pptx' ? await readPptx(buf) : await readDocx(buf);
          if (!out.length) { errs.push(`${f.name}: no slides or text found.`); continue; }
          const fileSum = await sha256Hex(buf);
          for (const p of out) {
            const warnings = p.text.trim().length < 40 && !p.image ? [`Almost no text on this ${ok === 'pptx' ? 'slide' : 'part'}.`] : p.image && p.text.trim().length < 40 ? ['This slide is mostly a picture. After saving, “Read text from photos” reads it.'] : [];
            added.push({ key: `k${++keySeq}`, kind: 'doc', name: `${f.name} ${p.label}`, blob: p.image ?? undefined, url: p.image ? URL.createObjectURL(p.image) : undefined, text: p.text, rotation: 0, warnings, checksum: await sha256Hex(`${fileSum}:${p.index}`) });
          }
          orig.push({ blob: f, name: f.name });
        } else if (kind === 'text') {
          const all = (await f.text()).trim();
          if (!all) { errs.push(`${f.name}: the file is empty.`); continue; }
          const parts = splitTextPages(all);
          for (const [i, t] of parts.entries()) added.push({ key: `k${++keySeq}`, kind: 'text', name: parts.length > 1 ? `${f.name} part ${i + 1}` : f.name, text: t, rotation: 0, warnings: [], checksum: await sha256Hex(t) });
          orig.push({ blob: f, name: f.name });
        } else if (kind === 'old-office') {
          errs.push(`${f.name}: an older PowerPoint or Word file (.ppt or .doc). Open it and save it as PPTX, DOCX or PDF, then add that.`);
        } else {
          errs.push(`${f.name}: unsupported file type. ${SUPPORTED.note}`);
        }
      } catch (e) {
        errs.push(`${f.name}: could not be read (${(e as Error).message}).`);
      }
    }
    const seen = new Set(pages.map((p) => p.checksum));
    for (const a of added) if (seen.has(a.checksum)) a.warnings.push('Looks identical to another page in this batch.'); else seen.add(a.checksum);
    setPages((p) => [...p, ...added]);
    setOriginals((o) => [...o, ...orig]);
    setErrors(errs);
    setBusy(null);
  }

  async function retake(files: FileList | null) {
    const f = files?.[0];
    if (!f || !retakeKey) return;
    const kind = await sniffKind(f);
    if (!['jpeg', 'png', 'webp', 'heic'].includes(kind)) { setErrors([`${f.name}: please choose a photo (JPG, PNG, WebP or iPhone HEIC).`]); return; }
    let blob: Blob = f, name = f.name;
    if (kind === 'heic') {
      try {
        const { heicToJpeg } = await import('../../adapters/document/heic');
        blob = await heicToJpeg(f); name = f.name.replace(/\.(heic|heif)$/i, '.jpg');
      } catch (e) { setErrors([`${f.name}: could not be converted (${(e as Error).message}).`]); return; }
    }
    const item = await imageItem(blob, name);
    setPages((ps) => ps.map((p) => (p.key === retakeKey ? { ...item, key: p.key } : p)));
    setOriginals((o) => [...o, { blob, name }]);
    setRetakeKey(null);
  }

  const move = (i: number, d: -1 | 1) => setPages((ps) => { const n = [...ps]; const j = i + d; if (j < 0 || j >= n.length) return ps; [n[i], n[j]] = [n[j], n[i]]; return n; });

  async function ensureUnit(): Promise<string> {
    if (unitId) return unitId;
    let sid = subjectId;
    if (!sid) {
      if (!newSubject.trim()) throw new Error('Choose or name a subject.');
      sid = (await repo.putSubject(db, newSubject)).id;
    }
    if (!newUnit.trim()) throw new Error('Name the unit (for example “Chapter 4”).');
    return (await repo.putUnit(db, sid, newUnit, examDate)).id;
  }

  async function save(force = false) {
    setErrors([]);
    if (!pages.length) { setErrors(['Add at least one page.']); return; }
    const checksum = await sha256Hex(pages.map((p) => p.checksum).join('|'));
    if (!force && !appendTo) {
      const existing = await findSourceByChecksum(db, checksum);
      if (existing) { setDupe(existing); return; }
    }
    setBusy(account ? 'Saving…' : 'Saving on this device…');
    try {
      const uid = await ensureUnit();
      const { rotateImage } = await import('../../adapters/document/image');
      const newPages: NewPage[] = [];
      for (const p of pages) {
        const image = p.blob && p.rotation ? await rotateImage(p.blob, p.rotation) : p.blob;
        newPages.push({ text: p.text, textOrigin: p.kind === 'pdf' || p.kind === 'doc' ? 'embedded' : p.kind === 'text' ? 'pasted' : 'none', image: image ?? null, warnings: p.warnings });
      }
      let sourceId = appendTo;
      if (appendTo) await appendPages(db, appendTo, newPages);
      else {
        const kinds = new Set(pages.map((p) => p.kind));
        const kind: Source['kind'] = kinds.size > 1 ? 'mixed' : kinds.has('pdf') ? 'pdf' : kinds.has('doc') ? 'document' : kinds.has('image') ? 'images' : 'text';
        sourceId = (await createSource(db, { unitId: uid, title: title || pages[0].name, kind, checksum, originals, pages: newPages, teacher: teacher || undefined })).id;
      }
      refresh();
      toast(account ? `Saved ${pages.length} page(s) to your game.` : `Saved ${pages.length} page(s). Nothing has been sent anywhere.`);
      navigate(`source/${sourceId}?build=1`);
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally { setBusy(null); }
  }

  if (!study) return null;
  return (
    <div>
      <h1>Scan / Import</h1>
      <HostLine humanId="HUMAN-OATS" screen="import" />
      <p className="notice info small">{account
        ? 'Pages are saved privately to your PokerMans account so you can use them on any device. Only you and the person who runs PokerMans can see them. Nothing goes to an AI service unless you choose Claude to read them.'
        : 'Pages are stored privately in this browser. Nothing is uploaded.'} {SUPPORTED.note}</p>

      <section className="panel stack" aria-labelledby="add-h">
        <h2 id="add-h">1. Add pages</h2>
        <div className="row gap">
          <button className="btn primary big" onClick={() => cameraRef.current?.click()}>📷 Take photo</button>
          <button className="btn big" onClick={() => filesRef.current?.click()}>Choose files (photos, PDF, slides, Word)</button>
        </div>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <input ref={filesRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.heic,.heif,.pptx,.docx,.txt,.md,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <input ref={retakeRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { retake(e.target.files); e.target.value = ''; }} />
        <p className="muted small">“Take photo” opens the rear camera on most phones. If it doesn't, it falls back to the file picker. Add pages one at a time or many at once.</p>
        <details>
          <summary>Paste or type text as a page</summary>
          <textarea aria-label="Pasted text" value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} />
          <button className="btn" onClick={async () => { if (!paste.trim()) return; setPages((p) => [...p, { key: `k${++keySeq}`, kind: 'text', name: 'Pasted text', text: paste.trim(), rotation: 0, warnings: [], checksum: '' }]); const c = await sha256Hex(paste.trim()); setPages((ps) => ps.map((x, i) => (i === ps.length - 1 ? { ...x, checksum: c } : x))); setPaste(''); }}>Add as page</button>
        </details>
        {busy && <p role="status">{busy}</p>}
        {errors.length > 0 && <ul className="notice danger" role="alert">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      </section>

      {pages.length > 0 && (
        <section className="panel" aria-labelledby="pv-h">
          <h2 id="pv-h">2. Check pages ({pages.length})</h2>
          <ol className="page-thumbs">
            {pages.map((p, i) => (
              <li key={p.key} className="page-thumb">
                <div className="thumb-img">
                  {p.url ? <img src={p.url} alt={`Page ${i + 1}: ${p.name}`} style={{ transform: `rotate(${p.rotation}deg)` }} /> : <div className="text-thumb">{p.text.slice(0, 400)}</div>}
                </div>
                <strong className="small">Page {i + 1}</strong>
                <span className="muted small" style={{ overflowWrap: 'anywhere' }}>{p.name}{(p.kind === 'pdf' || p.kind === 'doc') && p.text ? ' · has text' : ''}</span>
                {p.warnings.map((w, j) => <span key={j} className="chip warn small">{w}</span>)}
                <div className="thumb-actions">
                  <button className="btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} up`}>↑</button>
                  <button className="btn" onClick={() => move(i, 1)} disabled={i === pages.length - 1} aria-label={`Move page ${i + 1} down`}>↓</button>
                  {p.blob && <button className="btn" onClick={() => setPages((ps) => ps.map((x) => (x.key === p.key ? { ...x, rotation: (((x.rotation + 90) % 360) as PageItem['rotation']) } : x)))} aria-label={`Rotate page ${i + 1}`}>⟳</button>}
                  {p.kind === 'image' && <button className="btn" onClick={() => { setRetakeKey(p.key); retakeRef.current?.click(); }} aria-label={`Retake page ${i + 1}`}>Retake</button>}
                  <button className="btn danger" onClick={() => setPages((ps) => ps.filter((x) => x.key !== p.key))} aria-label={`Remove page ${i + 1}`}>✕</button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="panel stack" aria-labelledby="dest-h">
        <h2 id="dest-h">3. Where does it go?</h2>
        <div><label htmlFor="imp-unit">Unit</label>
          <select id="imp-unit" value={unitId} onChange={(e) => { setUnitId(e.target.value); setAppendTo(''); }}>
            <option value="">+ New unit…</option>
            {study.subjects.map((s) => (
              <optgroup key={s.id} label={s.name}>{study.units.filter((u) => u.subjectId === s.id && !u.archived).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup>
            ))}
          </select>
        </div>
        {!unitId && (
          <div className="grid-2">
            <div><label htmlFor="imp-subj">Subject</label>
              <select id="imp-subj" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">+ New subject…</option>{study.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              {!subjectId && <input aria-label="New subject name" placeholder="e.g. Chemistry" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} style={{ marginTop: 6 }} />}
            </div>
            <div><label htmlFor="imp-newunit">Unit name</label><input id="imp-newunit" placeholder="e.g. Chapter 4" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} /></div>
            <div><label htmlFor="imp-date">Test date (optional)</label><input id="imp-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} /></div>
          </div>
        )}
        {unitSources.length > 0 && (
          <div><label htmlFor="imp-append">Add to</label>
            <select id="imp-append" value={appendTo} onChange={(e) => setAppendTo(e.target.value)}>
              <option value="">A new source</option>
              {unitSources.map((s) => <option key={s.id} value={s.id}>Append to “{s.title}”</option>)}
            </select>
            <p className="muted small">Appending adds pages at the end. Existing pages, questions and progress stay as they are.</p>
          </div>
        )}
        {!appendTo && (
          <div className="grid-2">
            <div><label htmlFor="imp-title">Source title</label><input id="imp-title" placeholder="e.g. Textbook pp. 112–124" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div><label htmlFor="imp-teacher">Teacher / source note (optional)</label><input id="imp-teacher" value={teacher} onChange={(e) => setTeacher(e.target.value)} /></div>
          </div>
        )}
        <button className="btn primary big" onClick={() => save()} disabled={!!busy || !pages.length}>Save and make study material</button>
        <p className="muted small">Next, PokerMans reads the pages and writes practice questions from them automatically.</p>
      </section>

      {dupe && (
        <Confirm title="Looks like a duplicate" confirmLabel="Save anyway" onClose={() => setDupe(null)} onConfirm={() => save(true)}>
          <p>These exact pages were already imported as “{dupe.title}”. You can open that source instead, or save a second copy.</p>
          <a href={`#/source/${dupe.id}`}>Open existing source</a>
        </Confirm>
      )}
    </div>
  );
}
