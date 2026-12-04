import { useState, type ReactNode } from 'react';
import { Modal } from './cards/CardInspect';
import { useApp } from '../app/store';

export function Confirm({ title, children, confirmLabel = 'Confirm', danger = false, onConfirm, onClose }: { title: string; children: ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => Promise<void> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack">
        {children}
        {err && <p className="notice danger" role="alert">{err}</p>}
        <div className="row gap">
          <button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy} onClick={async () => {
            setBusy(true); setErr(null);
            try { await onConfirm(); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
          }}>{busy ? 'Working…' : confirmLabel}</button>
          <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

export function Points({ n, signed = false }: { n: number; signed?: boolean }) {
  const { currency } = useApp();
  return <span>{signed && n > 0 ? '+' : ''}{n} {currency.short}</span>;
}

export function Back({ to, label }: { to: string; label: string }) {
  return <p className="breadcrumb"><a href={`#/${to}`}>← {label}</a></p>;
}

let audioCtx: AudioContext | null = null;
/** Optional short tones. Off by default; respects the volume setting. */
export function playTone(kind: 'good' | 'flip' | 'soft', volume: number) {
  try {
    audioCtx ??= new AudioContext();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = kind === 'good' ? 880 : kind === 'flip' ? 520 : 330;
    g.gain.value = Math.max(0, Math.min(1, volume)) * 0.15;
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.09);
  } catch { /* no audio available */ }
}
export function useSound() {
  const { settings } = useApp();
  return (k: 'good' | 'flip' | 'soft') => { if (settings.soundOn) playTone(k, settings.volume); };
}
