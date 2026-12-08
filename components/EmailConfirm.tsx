'use client';

import type { EmailDraft } from '@/lib/clientTools';
import { Icon } from './ds/Icon';

export type PendingEmail = { callId: string; draft: EmailDraft; busy: boolean; error: string | null };

/** The human-in-the-loop gate: nothing is emailed until the user presses Send (or says “send”). */
export function EmailConfirm({
  pending,
  signedIn,
  voice,
  onChange,
  onSend,
  onMailto,
  onCancel,
}: {
  pending: PendingEmail;
  signedIn: boolean;
  voice: boolean;
  onChange: (d: EmailDraft) => void;
  onSend: () => void;
  onMailto: () => void;
  onCancel: () => void;
}) {
  const { draft, busy, error } = pending;
  return (
    <div className="ds-approval">
      <div role="alertdialog" aria-labelledby="email-confirm-title" className="ds-approval-card">
        <div id="email-confirm-title" className="ds-approval-title">
          <Icon name="message" size={18} /> Review email before sending
          {voice && <small>or say “send” / “cancel”</small>}
        </div>
        <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
          <label>
            <span className="ds-eyebrow" style={{ display: 'block', marginBottom: 5 }}>To</span>
            <input className="ds-input" value={draft.to} onChange={(e) => onChange({ ...draft, to: e.target.value })} disabled={busy} inputMode="email" />
          </label>
          <label>
            <span className="ds-eyebrow" style={{ display: 'block', marginBottom: 5 }}>Subject</span>
            <input className="ds-input" value={draft.subject} onChange={(e) => onChange({ ...draft, subject: e.target.value })} disabled={busy} />
          </label>
          <label>
            <span className="ds-eyebrow" style={{ display: 'block', marginBottom: 5 }}>Message</span>
            <textarea className="ds-textarea ds-scroll" style={{ minHeight: 120, maxHeight: 224 }} value={draft.body} onChange={(e) => onChange({ ...draft, body: e.target.value })} disabled={busy} />
          </label>
        </div>
        {error && <p style={{ color: 'var(--ds-danger)' }} role="alert">{error}</p>}
        <div className="ds-approval-actions" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
          {!signedIn && <span style={{ marginRight: 'auto', fontSize: 12.5, color: 'var(--ds-text-3)' }}>Sign in to send directly from the app.</span>}
          <button type="button" className="ds-btn ds-btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="ds-btn ds-btn-outline" onClick={onMailto} disabled={busy}>Open in mail app</button>
          <button type="button" className="ds-btn ds-btn-primary" onClick={onSend} disabled={busy || !signedIn}>{busy ? 'Sending…' : 'Send'}</button>
        </div>
      </div>
    </div>
  );
}
