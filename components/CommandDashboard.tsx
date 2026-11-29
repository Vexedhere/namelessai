'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getModel } from '@/lib/models';
import type { Chat } from '@/lib/types';

type Props = {
  chats: Chat[];
  modelName: string;
  signedIn: boolean;
  userName?: string;
  /** send a complete prompt right away */
  onLaunch: (prompt: string) => void;
  /** put text in the composer so the person can finish it */
  onPrefill: (text: string) => void;
  onAgent: () => void;
  onTools: () => void;
  onDevices: () => void;
  onVoice?: () => void;
  onSelectChat: (id: string) => void;
};

const svg = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

/** Complete, genuinely useful prompts that can be sent as they are. */
const SUGGESTED = [
  'Explain React Server Components with a small example, as if I am new to React',
  'Write a Supabase row-level-security policy for a notes app and explain each rule',
  'Review this API design and suggest improvements: ',
  'Turn my rough notes into a clear one-page summary with action items: ',
];

function timeAgo(ts: number): string {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 8 ? `${d}d ago` : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function CommandDashboard({ chats, modelName, signedIn, userName, onLaunch, onPrefill, onAgent, onTools, onDevices, onVoice, onSelectChat }: Props) {
  const firstName = userName?.trim().split(/\s+/)[0];
  const recent = useMemo(() => [...chats].filter((c) => c.messages.length).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4), [chats]);

  // The greeting depends on the visitor's local clock, so it is computed after mount (no hydration mismatch).
  const [part, setPart] = useState<string | null>(null);
  useEffect(() => {
    const h = new Date().getHours();
    setPart(h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Working late');
  }, []);
  const greeting = `${part ?? 'Welcome'}${firstName ? `, ${firstName}` : ''}`;

  const modes: { key: string; title: string; hint: string; icon: ReactNode; run: () => void; accent?: boolean }[] = [
    { key: 'agent', title: 'Agent', hint: 'Give it a goal. It plans, uses tools and checks its own results.', accent: true, run: onAgent,
      icon: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" /></>) },
    { key: 'research', title: 'Research', hint: 'Investigate a topic, compare sources, separate facts from guesses.', run: () => onPrefill('/research '),
      icon: svg(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>) },
    { key: 'code', title: 'Code', hint: 'Build features, review changes and explain errors.', run: () => onPrefill('/code '),
      icon: svg(<><path d="m8 7-5 5 5 5" /><path d="m16 7 5 5-5 5" /><path d="m13.5 5-3 14" /></>) },
    { key: 'write', title: 'Creative', hint: 'Draft, rewrite and brainstorm in your own voice.', run: () => onPrefill('/write '),
      icon: svg(<><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" /></>) },
  ];

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-9 px-4 pb-6 pt-10 sm:px-6 sm:pt-14">
      <header className="animate-rise">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300/90">NamelessAI · Your Intelligence Workspace</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{greeting}.</h1>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-zinc-400">
          Ask a question below, or pick a mode. <b className="font-medium text-zinc-200">Chat</b> answers in one pass; <b className="font-medium text-zinc-200">Agent</b> works through a task step by step with tools.
        </p>
      </header>

      <section aria-label="Modes" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {modes.map((m) => (
          <button
            key={m.key}
            onClick={m.run}
            className={`group flex items-start gap-4 rounded-3xl border p-4 text-left transition hover:-translate-y-0.5 ${
              m.accent
                ? 'border-cyan-400/30 bg-gradient-to-br from-cyan-400/[0.14] to-white/[0.02] hover:border-cyan-400/55'
                : 'border-white/[0.08] bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.055]'
            }`}
          >
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${m.accent ? 'bg-cyan-400/20 text-cyan-200' : 'bg-white/[0.06] text-zinc-300 group-hover:text-white'}`}>{m.icon}</span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-white">{m.title}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-zinc-400">{m.hint}</span>
            </span>
          </button>
        ))}
      </section>

      <section aria-label="Suggested prompts">
        <h2 className="pb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Try asking</h2>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.map((p) => (
            <button
              key={p}
              onClick={() => (p.endsWith(' ') ? onPrefill(p) : onLaunch(p))}
              className="max-w-full truncate rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-left text-[13px] text-zinc-300 transition hover:border-cyan-400/40 hover:bg-white/[0.06] hover:text-white"
              title={p}
            >
              {p.trim()}
            </button>
          ))}
        </div>
      </section>

      {recent.length > 0 && (
        <section aria-label="Recent conversations">
          <h2 className="pb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Recent conversations</h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {recent.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => onSelectChat(c.id)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 text-left transition hover:border-white/20 hover:bg-white/[0.055]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-zinc-100">{c.title || 'Untitled conversation'}</span>
                    <span className="mt-0.5 block truncate text-xs text-zinc-500">{getModel(c.model).name} · {timeAgo(c.updatedAt)}</span>
                  </span>
                  <span aria-hidden className="text-zinc-600">↗</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-4 text-xs text-zinc-500">
        <span>{signedIn ? 'Chats sync to your account' : 'Guest session: chats are not saved'}</span>
        <span>Model: {modelName}</span>
        <button type="button" onClick={onTools} className="transition hover:text-cyan-300">Tool directory ↗</button>
        <button type="button" onClick={onDevices} className="transition hover:text-cyan-300">Connected devices ↗</button>
        {onVoice && <button type="button" onClick={onVoice} className="transition hover:text-cyan-300">Voice mode ↗</button>}
      </footer>
    </main>
  );
}
