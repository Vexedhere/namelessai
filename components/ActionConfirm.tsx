'use client';

import { Icon } from './ds/Icon';

export type PendingConfirm = { title: string; detail: string; danger?: boolean };

/** Gate for actions that change the real computer. Nothing happens until the user taps Allow (or says “yes”). */
export function ActionConfirm({
  pending,
  voice,
  onAllow,
  onDeny,
}: {
  pending: PendingConfirm;
  voice: boolean;
  onAllow: () => void;
  onDeny: () => void;
}) {
  return (
    <div className="ds-approval">
      <div role="alertdialog" aria-labelledby="confirm-title" className={`ds-approval-card ${pending.danger ? 'is-danger' : ''}`}>
        <div id="confirm-title" className="ds-approval-title">
          <Icon name="shield" size={18} /> {pending.title}
          {voice && <small>or say “yes” / “no”</small>}
        </div>
        <p>{pending.detail}</p>
        <div className="ds-approval-actions">
          <button type="button" className="ds-btn ds-btn-ghost" onClick={onDeny}>Cancel</button>
          <button type="button" className="ds-btn ds-btn-primary" onClick={onAllow}>Allow</button>
        </div>
      </div>
    </div>
  );
}
