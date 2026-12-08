'use client';

import { useMemo, useState } from 'react';
import { APP_VERSION_LABEL } from '@/lib/version';
import type { Chat, Message } from '@/lib/types';
import type { Profile } from '@/lib/useAuth';
import { getModel } from '@/lib/models';
import { Avatar } from './Avatar';
import { Icon, type IconName } from './ds/Icon';
import { ModelOrb } from './ModelPicker';
import { ThemeButton } from './ThemeButton';

type Tier = 'FREE' | 'BASE' | 'PLUS' | 'PRO';

const DAY = 86_400_000;
function bucketOf(updatedAt: number, now: number): string {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  if (updatedAt >= startOfToday) return 'Today';
  if (updatedAt >= startOfToday - DAY) return 'Yesterday';
  if (updatedAt >= startOfToday - 7 * DAY) return 'Previous 7 days';
  return 'Older';
}

export function Sidebar({
  chats,
  voiceTranscript = [],
  activeId,
  open,
  onClose,
  collapsed = false,
  onToggleCollapsed,
  onNew,
  onHome,
  onAgentMode,
  onShortcut,
  onOpenTools,
  onOpenSettings,
  agentMode,
  pinned,
  onTogglePin,
  onSelect,
  onDelete,
  profile,
  tier = 'FREE',
  authReady,
  sync,
  onSignIn,
  onSignOut,
}: {
  chats: Chat[];
  voiceTranscript?: Message[];
  activeId: string | null;
  open: boolean;
  onClose: () => void;
  /** desktop icon-rail mode (ignored on mobile, where the sidebar is a drawer) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onNew: () => void;
  onHome: () => void;
  onAgentMode: () => void;
  /** start a chat of this kind: pre-fills the composer with the matching slash command */
  onShortcut: (kind: 'research' | 'code' | 'write') => void;
  onOpenTools: () => void;
  onOpenSettings: () => void;
  agentMode: boolean;
  pinned: string[];
  onTogglePin: (id: string) => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  profile: Profile | null;
  /** display only: real limits are enforced server-side */
  tier?: Tier;
  authReady: boolean;
  sync: 'off' | 'syncing' | 'synced' | 'error';
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const q = query.trim().toLowerCase();
  const syncLabel = { off: '', syncing: 'Syncing…', synced: 'Saved to your account', error: 'Sync failed' }[sync];

  const { pinnedChats, groups } = useMemo(() => {
    const now = Date.now();
    const matches = [...chats]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)));
    const pinSet = new Set(pinned);
    const pinnedChats = matches.filter((c) => pinSet.has(c.id));
    const order = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];
    const map = new Map<string, Chat[]>();
    for (const c of matches) {
      if (pinSet.has(c.id)) continue;
      const b = bucketOf(c.updatedAt, now);
      map.set(b, [...(map.get(b) ?? []), c]);
    }
    return { pinnedChats, groups: order.filter((b) => map.has(b)).map((b) => ({ label: b, items: map.get(b)! })) };
  }, [chats, pinned, q]);

  const go = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const navItems: { key: string; label: string; icon: IconName; active: boolean; run: () => void }[] = [
    { key: 'home', label: 'Home', icon: 'home', active: !agentMode && !activeId, run: onHome },
    { key: 'agent', label: 'Agent', icon: 'agent', active: agentMode, run: onAgentMode },
    { key: 'research', label: 'Research', icon: 'search', active: false, run: () => onShortcut('research') },
    { key: 'code', label: 'Code', icon: 'code', active: false, run: () => onShortcut('code') },
    { key: 'write', label: 'Creative', icon: 'sparkles', active: false, run: () => onShortcut('write') },
    { key: 'tools', label: 'Tools', icon: 'wrench', active: false, run: onOpenTools },
  ];

  const row = (c: Chat) => {
    const isPinned = pinned.includes(c.id);
    return (
      <li key={c.id} className={`ds-chat-row ${c.id === activeId ? 'is-active' : ''}`}>
        <button type="button" className="ds-chat-btn" onClick={go(() => onSelect(c.id))}>
          <ModelOrb model={getModel(c.model)} size={10} />
          <span>{c.title}</span>
        </button>
        {isPinned && <Icon name="pin" size={14} className="ds-chat-pin" />}
        <div className="ds-chat-actions">
          <button type="button" className="ds-icon-btn" onClick={() => onTogglePin(c.id)} aria-pressed={isPinned} aria-label={isPinned ? `Unpin ${c.title}` : `Pin ${c.title}`}>
            <Icon name="pin" size={15} />
          </button>
          <button type="button" className="ds-icon-btn" onClick={() => onDelete(c.id)} aria-label={`Delete ${c.title}`}>
            <Icon name="trash" size={15} />
          </button>
        </div>
      </li>
    );
  };

  return (
    <>
      {open && <div className="ds-side-scrim" onClick={onClose} />}
      <aside className={`ds-side ${open ? 'is-open' : ''} ${collapsed ? 'is-collapsed' : ''}`} aria-label="Sidebar">
        <div className="ds-side-head">
          <span className="ds-logo" aria-hidden>N</span>
          <div className="ds-brand">
            <b>NamelessAI</b>
            <small>by Nameless Labs · {APP_VERSION_LABEL}</small>
          </div>
          {onToggleCollapsed && (
            <button type="button" className="ds-icon-btn ds-side-collapse" onClick={onToggleCollapsed} aria-pressed={collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl/⌘ B)`}>
              <Icon name="panelLeft" />
            </button>
          )}
          <button type="button" className="ds-icon-btn ds-side-close" onClick={onClose} aria-label="Close sidebar" style={{ display: undefined }}>
            <Icon name="x" />
          </button>
        </div>

        <div className="ds-side-new">
          <button type="button" className="ds-btn ds-btn-soft ds-btn-block" onClick={go(onNew)} title="New chat (Ctrl/⌘ K)" aria-label="New chat">
            <Icon name="plus" size={17} />
            <span className="ds-label">New chat</span>
            <kbd className="ds-kbd">⌘K</kbd>
          </button>
        </div>

        <nav className="ds-side-nav" aria-label="Workspace">
          {navItems.map((item) => (
            <button type="button" key={item.key} className="ds-nav-item" aria-current={item.active ? 'page' : undefined} onClick={go(item.run)} title={item.label}>
              <Icon name={item.icon} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {chats.length > 0 && (
          <div className="ds-side-search">
            <Icon name="search" size={15} />
            <input className="ds-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search conversations" aria-label="Search conversations" />
          </div>
        )}

        {voiceTranscript.length > 12 && (
          <section className="ds-side-list" aria-label="Voice transcript" style={{ flex: 'none', maxHeight: 220 }}>
            <p className="ds-side-group">Voice transcript · {voiceTranscript.length}</p>
            <div className="ds-scroll" style={{ maxHeight: 170, display: 'grid', gap: 8, fontSize: 12.5 }}>
              {voiceTranscript.map((m) => (
                <div key={m.id}>
                  <b style={{ color: m.role === 'user' ? 'var(--ds-accent-hi)' : 'var(--ds-text-2)' }}>{m.role === 'user' ? 'You' : 'NamelessAI'}</b>
                  <p style={{ margin: '2px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--ds-text-2)' }}>{m.content}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <nav className="ds-side-list ds-scroll" aria-label="Chat history">
          {pinnedChats.length > 0 && (
            <>
              <p className="ds-side-group">Pinned</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{pinnedChats.map(row)}</ul>
            </>
          )}
          {groups.map((g) => (
            <div key={g.label}>
              <p className="ds-side-group">{g.label}</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{g.items.map(row)}</ul>
            </div>
          ))}
          {pinnedChats.length === 0 && groups.length === 0 && (
            <>
              <p className="ds-side-group">Conversations</p>
              <p className="ds-side-empty">{q ? 'No chats match your search.' : profile ? 'Your conversations will appear here.' : 'Sign in to save your chats. As a guest, they disappear when you close this page.'}</p>
            </>
          )}
        </nav>
        <div className="ds-side-fill" />

        <div className="ds-side-foot">
          {profile ? (
            <>
              {menu && (
                <>
                  <div className="ds-backdrop" onClick={() => setMenu(false)} />
                  <div className="ds-menu" role="menu">
                    <div style={{ padding: '8px 10px 6px' }}>
                      <div className="ds-eyebrow">Signed in as</div>
                      <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile.email || profile.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--ds-text-3)', marginTop: 2 }}>Plan: {tier}{syncLabel ? ` · ${syncLabel}` : ''}</div>
                    </div>
                    <div className="ds-menu-sep" />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 10px 6px', fontSize: 13.5 }}>
                      <span>Appearance</span>
                      <ThemeButton />
                    </div>
                    <button type="button" className="ds-menu-item" role="menuitem" onClick={() => { setMenu(false); onOpenSettings(); onClose(); }}>
                      <Icon name="sliders" size={17} /> Settings
                    </button>
                    <button type="button" className="ds-menu-item" role="menuitem" style={{ color: 'var(--ds-danger)' }} onClick={() => { setMenu(false); onSignOut(); }}>
                      <Icon name="logout" size={17} /> Sign out
                    </button>
                  </div>
                </>
              )}
              <button type="button" className="ds-account" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label="Account menu">
                <Avatar name={profile.name} src={profile.avatar} size={36} />
                <span className="ds-account-meta" style={{ minWidth: 0, flex: 1 }}>
                  <span className="ds-account-name"><span>{profile.name}</span><span className="ds-badge">{tier}</span></span>
                  <small><i className={sync === 'syncing' ? 'is-busy' : sync === 'error' ? 'is-error' : ''} />{syncLabel || 'Signed in'}</small>
                </span>
              </button>
            </>
          ) : (
            <div className="ds-guest-card">
              <b>Guest</b>
              <p>Sign in to keep your chats and settings across devices.</p>
              <button type="button" className="ds-btn ds-btn-primary ds-btn-block" onClick={onSignIn} disabled={!authReady}>Sign in</button>
              <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm ds-btn-block" style={{ marginTop: 6 }} onClick={() => { onOpenSettings(); onClose(); }}>
                <Icon name="sliders" size={15} /> Settings
              </button>
            </div>
          )}
          <p className="ds-side-credit">Powered by Mythical Studios</p>
        </div>
      </aside>
    </>
  );
}
