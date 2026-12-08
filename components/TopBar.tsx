'use client';

import { Icon } from './ds/Icon';

export function TopBar({
  title,
  assistantName,
  godmode,
  loading,
  scrolled,
  updatesUnread,
  canExport,
  onMenu,
  onChat,
  onAgent,
  onEditAssistant,
  onUpdates,
  onDevices,
  onSettings,
  onExport,
  onNew,
}: {
  /** title of the open conversation, if any */
  title: string | null;
  assistantName: string | null;
  godmode: boolean;
  loading: boolean;
  scrolled: boolean;
  updatesUnread: number;
  canExport: boolean;
  onMenu: () => void;
  onChat: () => void;
  onAgent: () => void;
  onEditAssistant: () => void;
  onUpdates: () => void;
  onDevices: () => void;
  onSettings: () => void;
  onExport: () => void;
  onNew: () => void;
}) {
  return (
    <header className={`ds-top ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="ds-top-left">
      <button type="button" className="ds-icon-btn ds-mobile-only" onClick={onMenu} aria-label="Open sidebar"><Icon name="menu" size={20} /></button>

      <div className="ds-top-title">
        <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={onEditAssistant} title="Customize your assistant">
          <Icon name="sparkles" size={15} />
          <span>{assistantName || 'Nameless AI'}</span>
        </button>
        {title && !godmode && (
          <>
            <i className="ds-hide-sm">/</i>
            <span className="ds-hide-sm">{title}</span>
          </>
        )}
      </div>
      </div>

      <nav className="ds-mode" aria-label="Workspace mode">
        <button type="button" onClick={onChat} aria-pressed={!godmode}><Icon name="message" size={15} /> Chat</button>
        <button type="button" onClick={onAgent} aria-pressed={godmode} className="is-agent"><Icon name="agent" size={15} /> Agent</button>
      </nav>

      <div className="ds-top-right">
        <span className={`ds-status ${loading ? 'is-busy' : ''}`} role="status"><i /><span>{loading ? (godmode ? 'Running' : 'Thinking') : 'Ready'}</span></span>
        <button type="button" className="ds-icon-btn" onClick={onUpdates} aria-label="Product updates" title="Product updates">
          <Icon name="bell" />
          {updatesUnread > 0 && <span className="ds-dot-badge">{updatesUnread > 9 ? '9+' : updatesUnread}</span>}
        </button>
        <button type="button" className="ds-icon-btn ds-hide-sm" onClick={onDevices} aria-label="Connected devices" title="Connected devices"><Icon name="laptop" /></button>
        {canExport && <button type="button" className="ds-icon-btn ds-hide-sm" onClick={onExport} aria-label="Export chat as Markdown" title="Export conversation"><Icon name="download" /></button>}
        <button type="button" className="ds-icon-btn" onClick={onSettings} aria-label="Settings" title="Settings"><Icon name="sliders" /></button>
        <button type="button" className="ds-btn ds-btn-primary ds-btn-sm" onClick={onNew} aria-label="New chat" style={{ marginLeft: 6 }}><Icon name="plus" size={16} /><span className="ds-hide-sm">New</span></button>
      </div>
    </header>
  );
}
