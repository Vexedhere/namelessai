'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getModel } from '@/lib/models';
import type { Chat } from '@/lib/types';
import { Icon, type IconName } from './ds/Icon';

type Props = {
  chats: Chat[];
  modelName: string;
  signedIn: boolean;
  userName?: string;
  /** the large composer, rendered in the centre of the page */
  composer: ReactNode;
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

export function CommandDashboard({ chats, modelName, signedIn, userName, composer, onLaunch, onPrefill, onAgent, onTools, onDevices, onVoice, onSelectChat }: Props) {
  const firstName = userName?.trim().split(/\s+/)[0];
  const recent = useMemo(() => [...chats].filter((c) => c.messages.length).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4), [chats]);

  // The greeting depends on the visitor's local clock, so it is computed after mount (no hydration mismatch).
  const [part, setPart] = useState<string | null>(null);
  useEffect(() => {
    const h = new Date().getHours();
    setPart(h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Working late');
  }, []);

  const shortcuts: { label: string; icon: IconName; run: () => void }[] = [
    { label: 'Agent', icon: 'agent', run: onAgent },
    { label: 'Research', icon: 'search', run: () => onPrefill('/research ') },
    { label: 'Code', icon: 'code', run: () => onPrefill('/code ') },
    { label: 'Creative', icon: 'sparkles', run: () => onPrefill('/write ') },
    { label: 'Summarize', icon: 'fileText', run: () => onPrefill('/summarize ') },
  ];

  return (
    <div className="ds-col ds-home">
      <header className="ds-home-hero ds-rise">
        <span className="ds-eyebrow"><i /> Your Intelligence Workspace</span>
        <h1>
          {part ?? 'Welcome'}
          {firstName ? <>, <em>{firstName}</em></> : null}.
          <br />What are we working on?
        </h1>
        <p>Ask anything, attach a file, or hand a multi-step task to the Agent.</p>
      </header>

      <div className="ds-home-composer ds-rise" style={{ animationDelay: '60ms' }}>{composer}</div>

      <div className="ds-shortcuts ds-rise" style={{ animationDelay: '110ms' }} role="group" aria-label="Quick modes">
        {shortcuts.map((s) => (
          <button type="button" key={s.label} className="ds-chip" onClick={s.run}>
            <Icon name={s.icon} size={16} /> {s.label}
          </button>
        ))}
      </div>

      <section className="ds-section ds-rise" style={{ animationDelay: '150ms' }} aria-label="Chat and Agent">
        <div className="ds-section-head"><h2>Two ways to work</h2></div>
        <div className="ds-compare">
          <div className="ds-card">
            <span className="ds-card-icon"><Icon name="message" size={20} /></span>
            <div>
              <h3>Chat</h3>
              <p>Fast answers in one pass. Best for questions, writing, explanations and quick code.</p>
              <ul>
                <li><Icon name="check" size={14} /> Streams a reply as it thinks</li>
                <li><Icon name="check" size={14} /> Edit, retry and branch ideas</li>
              </ul>
            </div>
          </div>
          <button type="button" className="ds-card is-agent" onClick={onAgent} style={{ flexDirection: 'column', gap: 10 }}>
            <span className="ds-card-icon"><Icon name="agent" size={20} /></span>
            <div>
              <h3>Agent</h3>
              <p>Give it an outcome. It plans, uses tools, asks before anything risky, then checks its work.</p>
              <ul>
                <li><Icon name="check" size={14} /> Step-by-step tool activity</li>
                <li><Icon name="check" size={14} /> Approval before sensitive actions</li>
              </ul>
            </div>
          </button>
        </div>
      </section>

      <section className="ds-section ds-rise" style={{ animationDelay: '190ms' }} aria-label="Suggested prompts">
        <div className="ds-section-head"><h2>Try asking</h2></div>
        <div className="ds-grid-2">
          {SUGGESTED.map((p) => (
            <button type="button" key={p} className="ds-suggest" onClick={() => (p.endsWith(' ') ? onPrefill(p) : onLaunch(p))} title={p}>
              <Icon name="sparkles" size={16} />
              <span>{p.trim()}</span>
            </button>
          ))}
        </div>
      </section>

      {recent.length > 0 && (
        <section className="ds-section ds-rise" style={{ animationDelay: '230ms' }} aria-label="Recent conversations">
          <div className="ds-section-head"><h2>Recent conversations</h2></div>
          <div className="ds-grid-2">
            {recent.map((c) => (
              <button type="button" key={c.id} className="ds-recent" onClick={() => onSelectChat(c.id)}>
                <div>
                  <b>{c.title || 'Untitled conversation'}</b>
                  <small>{getModel(c.model).name} · {timeAgo(c.updatedAt)}</small>
                </div>
                <Icon name="chevronRight" size={16} style={{ color: 'var(--ds-text-3)' }} />
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="ds-home-foot">
        <span>{signedIn ? 'Chats sync to your account' : 'Guest session: chats are not saved'}</span>
        <span>Model: {modelName}</span>
        <button type="button" onClick={onTools}>Tool directory</button>
        <button type="button" onClick={onDevices}>Connected devices</button>
        {onVoice && <button type="button" onClick={onVoice}>Voice mode</button>}
      </footer>
    </div>
  );
}
