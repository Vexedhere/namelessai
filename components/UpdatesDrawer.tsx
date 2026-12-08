'use client';

import { Icon } from './ds/Icon';

export type Announcement = { id: string; title: string; body: string; category: string; created_at: string };

export function UpdatesDrawer({ open, items, onClose }: { open: boolean; items: Announcement[]; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="ds-drawer-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label="Nameless Labs updates" className="ds-drawer">
        <div className="ds-modal-head">
          <div style={{ flex: 1 }}>
            <h2>What’s new</h2>
            <p>Product news, features and service notices from Nameless Labs.</p>
          </div>
          <button type="button" className="ds-icon-btn" onClick={onClose} aria-label="Close updates"><Icon name="x" /></button>
        </div>
        <div className="ds-modal-body ds-scroll" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {items.length ? (
            items.map((item) => (
              <article key={item.id} className="ds-update">
                <header><span>{item.category}</span><time>{new Date(item.created_at).toLocaleDateString()}</time></header>
                <h4>{item.title}</h4>
                <p>{item.body}</p>
              </article>
            ))
          ) : (
            <div className="ds-empty"><Icon name="bell" size={22} /><b>No announcements yet</b>Check back soon.</div>
          )}
        </div>
      </section>
    </div>
  );
}
