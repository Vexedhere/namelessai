import React, { useMemo, useState } from 'react';
import {
  Bot,
  BookOpen,
  Gamepad2,
  EyeOff,
  FileText,
  FolderOpen,
  LogOut,
  MessageSquare,
  Mic,
  Plus,
  Puzzle,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AuthUserProfile, Conversation, WorkspaceTab } from '../types';
import { GoogleSignInButton } from './ui/Primitives';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  user: AuthUserProfile | null;
  googleConnected: boolean;
  authLoading: boolean;
  onGoogleSignIn: () => void;
  onLogout: () => void;
  incognito: boolean;
  onToggleIncognito: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'learn', label: 'Nameless English', icon: BookOpen },
  { id: 'play', label: 'Play & Learn', icon: Gamepad2 },
  { id: 'agent', label: 'Agent Mode', icon: Bot },
  { id: 'voice', label: 'Voice Live', icon: Mic },
  { id: 'pdf', label: 'PDF Studio', icon: FileText },
  { id: 'library', label: 'Library', icon: FolderOpen },
  { id: 'plugins', label: 'Plugin Hub', icon: Puzzle },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  user,
  googleConnected,
  authLoading,
  onGoogleSignIn,
  onLogout,
  incognito,
  onToggleIncognito,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [search, setSearch] = useState('');

  const filteredConversations = useMemo(() => {
    if (!search.trim()) return conversations;
    const q = search.toLowerCase();
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, search]);

  const content = (
    <aside className="nameless-sidebar flex flex-col h-full w-[284px] bg-white/95 dark:bg-[#0B0B10]/94 border-r border-zinc-200/80 dark:border-white/[0.07] select-none">
      {/* Brand + New Chat */}
      <div className="flex items-center justify-between gap-2 px-4 h-14 border-b border-zinc-200/70 dark:border-white/[0.06] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectTab('chat');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 group cursor-pointer shrink-0"
        >
          <span className="w-7 h-7 rounded-[10px] bg-gradient-to-br from-violet-500/25 via-indigo-500/15 to-transparent border border-violet-400/30 dark:border-violet-400/35 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
            <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300" />
          </span>
          <span className="font-display font-bold text-sm tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
            NamelessAI
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onSelectTab('chat');
              onCloseMobile();
            }}
            title="New conversation (⌘N)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-medium bg-zinc-900 text-white dark:bg-white/[0.08] dark:text-zinc-100 dark:border dark:border-white/[0.08] hover:bg-zinc-800 dark:hover:bg-white/[0.13] transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Workspace Navigation */}
      <nav className="px-3 py-3.5 space-y-1 shrink-0" aria-label="Primary workspace navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`relative w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-violet-600/12 dark:bg-white/[0.09] text-zinc-950 dark:text-white border border-violet-500/20 dark:border-white/[0.09] shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 border border-transparent hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/50 dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-violet-600 dark:text-violet-400' : 'opacity-75'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'plugins' && googleConnected && (
                <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                  Live
                </span>
              )}
              {item.id === 'voice' && active && (
                <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-3 pb-3">
        <button type="button" onClick={() => { onSelectTab('settings'); onCloseMobile(); }} className="w-full flex items-center gap-3 rounded-2xl border border-sky-200/15 bg-gradient-to-r from-sky-300/[.08] to-indigo-300/[.07] px-3 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-sky-200/35">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-200/20 bg-sky-200/[.08] text-sky-200">✦</span>
          <span className="min-w-0"><span className="block text-xs font-semibold text-sky-50">Name your AI</span><span className="mt-0.5 block text-[10px] text-slate-400">Identity & personality</span></span>
          <span className="ml-auto text-sky-200/80">↗</span>
        </button>
      </div>

      {/* Incognito Switch */}
      <div className="px-3 pb-3.5 shrink-0">
        <button
          type="button"
          onClick={onToggleIncognito}
          className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-medium transition-all cursor-pointer ${
            incognito
              ? 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-amber-300 shadow-[0_0_24px_-8px_rgba(245,158,11,0.45)]'
              : 'border-zinc-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-300 dark:hover:border-white/15'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <EyeOff className="w-3.5 h-3.5 shrink-0" />
            <span>{incognito ? 'Incognito Active' : 'Incognito Mode'}</span>
          </span>
          <span className="text-[10px] font-mono opacity-80">{incognito ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Conversation History */}
      <div className="flex-1 min-h-0 flex flex-col border-t border-zinc-200/70 dark:border-white/[0.06]">
        <div className="px-3.5 pt-3 pb-2 shrink-0">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Conversations
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
              {incognito ? '0' : conversations.length}
            </span>
          </div>
          {!incognito && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter history..."
                className="w-full rounded-2xl border border-zinc-200/80 dark:border-white/[0.07] bg-white/75 dark:bg-white/[0.03] pl-8.5 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-violet-500/50 transition-colors"
              />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1">
          {incognito ? (
            <div className="px-3 py-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.07] text-[11px] text-amber-800 dark:text-amber-300/90 leading-relaxed">
              History saving and account sync are paused during Incognito Mode.
            </div>
          ) : filteredConversations.length === 0 ? (
            <p className="text-[11px] text-zinc-500 px-2 py-4 leading-relaxed">
              {user
                ? 'No conversations yet. Start chatting to save your history.'
                : 'Guest session active. Sign in to sync conversation history across reloads.'}
            </p>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = activeTab === 'chat' && activeConversationId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-1 rounded-2xl px-3 py-2 text-xs transition-all ${
                    isSelected
                      ? 'bg-violet-600/10 dark:bg-white/[0.08] text-zinc-950 dark:text-white border border-violet-500/15 dark:border-white/[0.07]'
                      : 'text-zinc-600 dark:text-zinc-400 border border-transparent hover:bg-zinc-200/50 dark:hover:bg-white/[0.04] hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onSelectTab('chat');
                      onCloseMobile();
                    }}
                    className="flex-1 text-left truncate py-0.5 cursor-pointer"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteConversation(conv.id);
                    }}
                    aria-label={`Delete ${conv.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-lg text-zinc-400 hover:text-red-500 transition-opacity cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Account Footer */}
      <div className="p-3.5 border-t border-zinc-200/70 dark:border-white/[0.06] shrink-0">
        {user ? (
          <div className="flex items-center justify-between gap-2 p-2 rounded-2xl bg-zinc-100/80 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06]">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-xl object-cover border border-white/10 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-xl bg-violet-600/20 text-violet-400 flex items-center justify-center text-xs font-semibold shrink-0">
                  {user.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  {user.displayName}
                </p>
                <p className="text-[11px] text-zinc-500 truncate">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <GoogleSignInButton onClick={onGoogleSignIn} loading={authLoading} fullWidth />
            <p className="text-[10.5px] text-zinc-500 leading-snug text-center">
              Guest mode · Sign in for Library sync, Gmail & Drive
            </p>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block h-full shrink-0">{content}</div>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-black/60 backdrop-blur-xs"
          onClick={onCloseMobile}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            {content}
          </div>
        </div>
      )}
    </>
  );
}
