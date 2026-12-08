import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  EyeOff,
  FileText,
  FolderOpen,
  MessageSquare,
  Mic,
  Moon,
  Plus,
  Puzzle,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import type { Conversation, LibraryItem, ThemeMode, WorkspaceTab } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  libraryItems: LibraryItem[];
  incognito: boolean;
  theme: ThemeMode;
  onNavigate: (tab: WorkspaceTab) => void;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onToggleIncognito: () => void;
  onToggleTheme: () => void;
}

interface CommandItem {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  conversations,
  libraryItems,
  incognito,
  theme,
  onNavigate,
  onSelectConversation,
  onNewChat,
  onToggleIncognito,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'new-chat',
        label: 'New Conversation',
        group: 'Actions',
        hint: '⌘N',
        icon: Plus,
        onSelect: () => {
          onNewChat();
          onNavigate('chat');
        },
      },
      {
        id: 'toggle-incognito',
        label: incognito ? 'Exit Incognito Mode' : 'Enter Incognito Mode',
        group: 'Actions',
        hint: '⌘⇧I',
        icon: EyeOff,
        onSelect: onToggleIncognito,
      },
      {
        id: 'toggle-theme',
        label: theme === 'dark' ? 'Switch to Light Appearance' : 'Switch to Obsidian Dark',
        group: 'Actions',
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: onToggleTheme,
      },
      {
        id: 'nav-chat',
        label: 'Chat Workspace',
        group: 'Workspace',
        icon: MessageSquare,
        onSelect: () => onNavigate('chat'),
      },
      {
        id: 'nav-agent',
        label: 'Agent Mode',
        group: 'Workspace',
        icon: Bot,
        onSelect: () => onNavigate('agent'),
      },
      {
        id: 'nav-pdf',
        label: 'PDF Studio',
        group: 'Workspace',
        icon: FileText,
        onSelect: () => onNavigate('pdf'),
      },
      {
        id: 'nav-library',
        label: 'Library',
        group: 'Workspace',
        icon: FolderOpen,
        onSelect: () => onNavigate('library'),
      },
      {
        id: 'nav-plugins',
        label: 'Plugin Hub (Gmail & Drive)',
        group: 'Workspace',
        icon: Puzzle,
        onSelect: () => onNavigate('plugins'),
      },
      {
        id: 'nav-voice',
        label: 'Voice Assistant',
        group: 'Workspace',
        icon: Mic,
        onSelect: () => onNavigate('voice'),
      },
      {
        id: 'nav-settings',
        label: 'Settings Control Center',
        group: 'Workspace',
        icon: Settings,
        onSelect: () => onNavigate('settings'),
      },
    ];

    const convItems: CommandItem[] = incognito
      ? []
      : conversations.slice(0, 8).map((c) => ({
          id: `conv-${c.id}`,
          label: c.title,
          group: 'Conversations',
          hint: `${c.messages.length} msgs`,
          icon: MessageSquare,
          onSelect: () => {
            onSelectConversation(c.id);
            onNavigate('chat');
          },
        }));

    const fileItems: CommandItem[] = libraryItems.slice(0, 8).map((f) => ({
      id: `file-${f.id}`,
      label: f.name,
      group: 'Library',
      hint: f.category,
      icon: FileText,
      onSelect: () => onNavigate('library'),
    }));

    const all = [...base, ...convItems, ...fileItems];
    if (!query.trim()) return all;
    const q = query.toLowerCase();
    return all.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [
    conversations,
    libraryItems,
    incognito,
    theme,
    query,
    onNavigate,
    onSelectConversation,
    onNewChat,
    onToggleIncognito,
    onToggleTheme,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((idx) => (items.length ? (idx + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((idx) => (items.length ? (idx - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/65 backdrop-blur-xs px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-xl rounded-[24px] border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#121218] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-200 dark:border-white/[0.07]">
          <Search className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations, library files, or jump to a workspace..."
            className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <span className="text-[11px] font-mono text-zinc-400 shrink-0">ESC</span>
        </div>

        <div className="max-h-80 overflow-y-auto py-2">
          {items.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-8">No matching commands or files.</p>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-violet-600/12 text-violet-600 dark:text-violet-300'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate font-medium">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-400">
                    <span>{item.group}</span>
                    {item.hint && <span className="font-mono">{item.hint}</span>}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
