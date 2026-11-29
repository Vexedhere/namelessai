'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { APP_VERSION_LABEL } from '@/lib/version';
import type { Chat, Message } from '@/lib/types';
import type { Profile } from '@/lib/useAuth';
import { getModel } from '@/lib/models';
import { Avatar } from './Avatar';
import { CloseIcon, PlusIcon, TrashIcon, WrenchIcon } from './Icons';
import { ModelOrb } from './ModelPicker';
import { ThemeButton } from './ThemeButton';

type Tier = 'FREE' | 'BASE' | 'PLUS' | 'PRO';

/** Small stroke icons used only by the sidebar navigation (kept local so Icons.tsx is untouched). */
const nav = (d: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const HomeGlyph = () => nav(<><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10v9.5h13V10" /></>);
const AgentGlyph = () => nav(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></>);
const ResearchGlyph = () => nav(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>);
const CodeGlyph = () => nav(<><path d="m8 7-5 5 5 5" /><path d="m16 7 5 5-5 5" /><path d="m13.5 5-3 14" /></>);
const CreateGlyph = () => nav(<><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" /></>);
const PinGlyph = ({ filled }: { filled?: boolean }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 17v5" />
    <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z" />
  </svg>
);
const CollapseGlyph = ({ collapsed }: { collapsed: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4" width="18" height="16" rx="4" />
    <path d="M9 4v16" />
    <path d={collapsed ? 'm13.5 10 2 2-2 2' : 'm15.5 10-2 2 2 2'} />
  </svg>
);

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
  /** go to the home screen in plain chat mode */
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

  const homeActive = !agentMode && !activeId;
  const go = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const navItems: { key: string; label: string; hint: string; icon: ReactNode; active: boolean; run: () => void }[] = [
    { key: 'home', label: 'Home', hint: 'Start something new', icon: <HomeGlyph />, active: homeActive, run: onHome },
    { key: 'agent', label: 'Agent', hint: 'Plan, use tools, verify', icon: <AgentGlyph />, active: agentMode, run: onAgentMode },
    { key: 'research', label: 'Research', hint: 'Compare sources, cite evidence', icon: <ResearchGlyph />, active: false, run: () => onShortcut('research') },
    { key: 'code', label: 'Code', hint: 'Build, review and debug', icon: <CodeGlyph />, active: false, run: () => onShortcut('code') },
    { key: 'write', label: 'Creative', hint: 'Writing and ideas', icon: <CreateGlyph />, active: false, run: () => onShortcut('write') },
  ];

  const row = (c: Chat) => {
    const active = c.id === activeId;
    const isPinned = pinned.includes(c.id);
    return (
      <li key={c.id} className="group relative">
        <button
          onClick={go(() => onSelect(c.id))}
          className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 pr-16 text-left text-sm transition ${
            active ? 'bg-white/[0.09] text-white' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
          }`}
        >
          <ModelOrb model={getModel(c.model)} size={10} />
          <span className="truncate">{c.title}</span>
        </button>
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
          <button
            onClick={() => onTogglePin(c.id)}
            aria-label={isPinned ? `Unpin chat ${c.title}` : `Pin chat ${c.title}`}
            aria-pressed={isPinned}
            className={`rounded-lg p-1.5 transition hover:bg-white/10 ${isPinned ? 'text-cyan-300' : 'text-zinc-500 hover:text-zinc-100'}`}
          >
            <PinGlyph filled={isPinned} />
          </button>
          <button
            onClick={() => onDelete(c.id)}
            aria-label={`Delete chat ${c.title}`}
            className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/10 hover:text-red-300"
          >
            <TrashIcon width={15} height={15} />
          </button>
        </div>
        {isPinned && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-cyan-300/70 group-hover:hidden group-focus-within:hidden"><PinGlyph filled /></span>}
      </li>
    );
  };

  const sectionLabel = 'px-2 pb-1.5 pt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500';

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden" onClick={onClose} />}
      <aside
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`nl-sidebar fixed inset-y-0 left-0 z-50 flex w-[18.5rem] flex-col border-r border-white/[0.07] bg-[#0d0c14]/95 backdrop-blur-2xl transition-[transform,width] duration-300 md:static md:translate-x-0 ${
          collapsed ? 'md:w-[4.75rem]' : 'md:w-[18.5rem]'
        } ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* brand */}
        <div className={`flex items-center justify-between px-4 pb-3 pt-5 ${collapsed ? 'md:flex-col md:gap-3 md:px-2' : ''}`}>
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-cyan-400 to-accent text-sm font-bold text-white shadow-[0_6px_24px_rgb(var(--brand-500)/0.35)]">N</span>
            <div className={`leading-tight ${collapsed ? 'md:hidden' : ''}`}>
              <h1 className="text-[15px] font-semibold tracking-tight text-white">NamelessAI</h1>
              <p className="text-[11px] text-zinc-500">
                by Nameless Labs · <span className="font-mono">{APP_VERSION_LABEL}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center">
            {onToggleCollapsed && (
              <button
                onClick={onToggleCollapsed}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-pressed={collapsed}
                title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl/⌘ B)`}
                className="hidden rounded-xl p-2 text-zinc-400 transition hover:bg-white/10 hover:text-white md:block"
              >
                <CollapseGlyph collapsed={collapsed} />
              </button>
            )}
            <button onClick={onClose} aria-label="Close sidebar" className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white md:hidden">
              <CloseIcon />
            </button>
          </div>
        </div>

        {/* new chat */}
        <div className={`px-4 pb-2 ${collapsed ? 'md:px-2' : ''}`}>
          <button
            onClick={go(onNew)}
            title="New chat (Ctrl/⌘ K)"
            aria-label="New chat"
            className={`flex w-full items-center justify-center gap-2 rounded-2xl border border-cyan-400/25 bg-cyan-400/10 px-4 py-2.5 text-sm font-medium text-white transition hover:border-cyan-400/50 hover:bg-cyan-400/[0.17] ${collapsed ? 'md:px-0' : ''}`}
          >
            <PlusIcon width={16} height={16} />
            <span className={collapsed ? 'md:hidden' : ''}>New chat</span>
            <kbd className={`ml-auto rounded-md border border-white/10 px-1.5 py-px font-mono text-[10px] text-zinc-400 ${collapsed ? 'md:hidden' : 'hidden sm:inline'}`}>⌘K</kbd>
          </button>
        </div>

        {/* workspace navigation: every entry starts a real flow */}
        <nav aria-label="Workspace" className={`px-3 pb-1 ${collapsed ? 'md:px-2' : ''}`}>
          <p className={`${sectionLabel} ${collapsed ? 'md:hidden' : ''}`}>Workspace</p>
          <ul className="space-y-0.5">
            {navItems.map((item) => (
              <li key={item.key}>
                <button
                  onClick={go(item.run)}
                  title={`${item.label}: ${item.hint}`}
                  aria-current={item.active ? 'page' : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition ${collapsed ? 'md:justify-center' : ''} ${
                    item.active ? 'bg-cyan-400/[0.13] text-white shadow-[inset_0_0_0_1px_rgb(var(--brand-400)/0.25)]' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                  }`}
                >
                  <span className={item.active ? 'text-cyan-300' : ''}>{item.icon}</span>
                  <span className={`min-w-0 flex-1 ${collapsed ? 'md:hidden' : ''}`}>
                    <span className="block font-medium leading-tight">{item.label}</span>
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                onClick={go(onOpenTools)}
                title="Tool directory: search available capabilities"
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm text-zinc-400 transition hover:bg-white/[0.05] hover:text-zinc-100 ${collapsed ? 'md:justify-center' : ''}`}
              >
                <WrenchIcon width={18} height={18} />
                <span className={`min-w-0 flex-1 font-medium leading-tight ${collapsed ? 'md:hidden' : ''}`}>Tools</span>
              </button>
            </li>
          </ul>
        </nav>

        {/* search */}
        {chats.length > 0 && (
          <div className={`px-4 pb-1 pt-2 ${collapsed ? 'md:hidden' : ''}`}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations…"
              aria-label="Search conversations"
              className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-sm text-white placeholder-zinc-600 outline-none transition focus:border-cyan-400/50"
            />
          </div>
        )}

        {voiceTranscript.length > 12 && (
          <section className={`mx-3 mb-2 rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.05] p-2.5 ${collapsed ? 'md:hidden' : ''}`}>
            <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-cyan-200">Voice transcript · {voiceTranscript.length} messages</p>
            <div className="scroll-thin max-h-56 space-y-2 overflow-y-auto px-1" aria-label="Full voice conversation transcript">
              {voiceTranscript.map((message) => (
                <div key={message.id} className="text-xs leading-relaxed">
                  <span className={message.role === 'user' ? 'font-semibold text-cyan-200' : 'font-semibold text-zinc-400'}>{message.role === 'user' ? 'You' : 'NamelessAI'}</span>
                  <p className="whitespace-pre-wrap break-words text-zinc-300">{message.content}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* history */}
        <nav className={`scroll-thin flex-1 overflow-y-auto px-3 pb-2 ${collapsed ? 'md:hidden' : ''}`} aria-label="Chat history">
          {pinnedChats.length > 0 && (
            <>
              <p className={sectionLabel}>Pinned</p>
              <ul className="space-y-0.5">{pinnedChats.map(row)}</ul>
            </>
          )}
          {groups.map((g) => (
            <div key={g.label}>
              <p className={sectionLabel}>{g.label}</p>
              <ul className="space-y-0.5">{g.items.map(row)}</ul>
            </div>
          ))}
          {pinnedChats.length === 0 && groups.length === 0 && (
            <>
              <p className={sectionLabel}>Conversations</p>
              <p className="px-2 text-sm text-zinc-600">
                {q ? 'No chats match your search.' : profile ? 'Your conversations will appear here.' : 'Sign in to save your chats. As a guest, they disappear when you close this page.'}
              </p>
            </>
          )}
        </nav>
        {collapsed && <div className="hidden flex-1 md:block" />}

        {/* account */}
        <div className={`relative border-t border-white/[0.07] p-3 ${collapsed ? 'md:px-2' : ''}`}>
          {profile ? (
            <>
              {menu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                  <div className={`animate-pop absolute bottom-full z-20 mb-2 overflow-hidden rounded-2xl border border-white/10 bg-canvas p-1.5 shadow-2xl shadow-black/60 ${collapsed ? 'md:left-2 md:w-60' : ''} inset-x-3`}>
                    <div className="px-3 py-2 text-xs text-zinc-500">
                      Signed in as
                      <p className="truncate text-sm text-zinc-200">{profile.email || profile.name}</p>
                      <p className="mt-1 text-[11px] text-zinc-500">Plan: {tier}{syncLabel ? ` · ${syncLabel}` : ''}</p>
                    </div>
                    <div className="flex items-center justify-between rounded-xl px-3 py-1.5 text-xs text-zinc-400">
                      <span>Appearance</span>
                      <ThemeButton />
                    </div>
                    <button
                      onClick={() => {
                        setMenu(false);
                        onOpenSettings();
                        onClose();
                      }}
                      className="w-full rounded-xl px-3 py-2 text-left text-sm text-zinc-200 transition hover:bg-white/[0.06]"
                    >
                      Settings
                    </button>
                    <button
                      onClick={() => {
                        setMenu(false);
                        onSignOut();
                      }}
                      className="w-full rounded-xl px-3 py-2 text-left text-sm text-red-300 transition hover:bg-red-500/10"
                    >
                      Sign out
                    </button>
                  </div>
                </>
              )}
              <button
                onClick={() => setMenu((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menu}
                aria-label="Account menu"
                className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/[0.06] ${collapsed ? 'md:justify-center' : ''}`}
              >
                <Avatar name={profile.name} src={profile.avatar} size={38} />
                <span className={`min-w-0 flex-1 ${collapsed ? 'md:hidden' : ''}`}>
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-white">{profile.name}</span>
                    <span className="shrink-0 rounded-md border border-cyan-400/30 px-1.5 py-px text-[9px] font-semibold tracking-wider text-cyan-200">{tier}</span>
                  </span>
                  <span className="flex items-center gap-1.5 truncate text-xs text-zinc-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${sync === 'error' ? 'bg-red-400' : sync === 'syncing' ? 'animate-pulse bg-amber-400' : 'bg-emerald-400'}`} />
                    {syncLabel || 'Signed in'}
                  </span>
                </span>
              </button>
            </>
          ) : (
            <div className={`rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 ${collapsed ? 'md:border-0 md:bg-transparent md:p-0' : ''}`}>
              <div className={`flex items-center gap-3 ${collapsed ? 'md:hidden' : ''}`}>
                <Avatar size={38} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-white">Guest</span>
                  <span className="block truncate text-xs text-zinc-500">Not signed in · chats aren’t saved</span>
                </span>
              </div>
              <button
                onClick={onSignIn}
                disabled={!authReady}
                title="Sign in"
                className={`mt-3 w-full rounded-2xl bg-gradient-to-br from-cyan-400 to-cyan-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_6px_22px_rgb(var(--brand-500)/0.3)] transition hover:brightness-110 disabled:opacity-50 ${collapsed ? 'md:mt-0 md:px-0' : ''}`}
              >
                {collapsed ? <span className="hidden md:inline">→</span> : null}
                <span className={collapsed ? 'md:hidden' : ''}>Sign in</span>
              </button>
              <button
                onClick={() => {
                  onOpenSettings();
                  onClose();
                }}
                className={`mt-2 w-full rounded-xl px-3 py-1.5 text-center text-xs text-zinc-400 transition hover:bg-white/[0.05] hover:text-white ${collapsed ? 'md:hidden' : ''}`}
              >
                Settings
              </button>
            </div>
          )}
          <p className={`px-2 pb-1 pt-2.5 text-center text-[11px] text-zinc-600 ${collapsed ? 'md:hidden' : ''}`}>
            Powered by <span className="text-zinc-400">Mythical Studios</span>
          </p>
        </div>
      </aside>
    </>
  );
}
