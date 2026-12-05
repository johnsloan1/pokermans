import { useState } from 'react';
import { useApp } from '../app/store';
import { browserApi, sendToOwner } from '../adapters/sync/api';
import { Modal } from './cards/CardInspect';

const MAX = 2000;

/** "Feedback": type an idea for making PokerMans better; it goes to the person who runs it (admin Inbox). */
export function FeedbackButton() {
  const { account, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!account) return null;
  const send = async () => {
    setBusy(true); setErr(null);
    try {
      await sendToOwner(browserApi(), 'feedback', text.trim());
      setOpen(false); setText('');
      toast('Thanks! Your feedback was sent.');
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button className="btn small feedback-btn" onClick={() => setOpen(true)}>💡 Feedback</button>
      {open && (
        <Modal title="Ideas to make PokerMans better" onClose={() => setOpen(false)}>
          <div className="stack">
            <p className="small muted">Something confusing, a bug, a question that keeps going wrong, a feature you'd like? Type it here. It goes to the person who runs PokerMans, with your name.</p>
            <label htmlFor="fb-text" className="sr-only">Your feedback</label>
            <textarea id="fb-text" rows={6} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="I wish…" />
            <div className="row spread small"><span className="muted">{text.length} / {MAX}</span></div>
            {err && <p className="notice danger" role="alert">{err}</p>}
            <div className="row gap">
              <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
              <button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
