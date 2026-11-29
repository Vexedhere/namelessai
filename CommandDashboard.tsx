'use client';

import { useMemo } from 'react';
import type { Chat } from '@/lib/types';
import { APP_TAGLINE } from '@/lib/version';

type Props = {
  chats: Chat[];
  modelName: string;
  signedIn: boolean;
  userName?: string;
  onLaunch: (prompt: string) => void;
  onAgent: () => void;
  onTools: () => void;
  onDevices: () => void;
  onVoice?: () => void;
  onSelectChat: (id: string) => void;
};

export function CommandDashboard({ chats, modelName, signedIn, userName, onLaunch, onAgent, onTools, onDevices, onVoice, onSelectChat }: Props) {
  const firstName = userName?.trim().split(/\s+/)[0];
  const recent = useMemo(() => [...chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5), [chats]);
  const quick = [
    { label: 'Code & debug', hint: 'Build, fix, or review software', prompt: 'Help me code and debug this. Ask for relevant code or errors if needed.' },
    { label: 'Research', hint: 'Compare sources and evidence', prompt: 'Research this topic thoroughly, compare reliable sources, and cite evidence: ' },
    { label: 'Work with files', hint: 'Analyse documents and data', prompt: 'Analyse the files I attach. Extract key information, compare data, and explain your findings.' },
    { label: 'Create', hint: 'Write, draft and shape ideas', prompt: 'Be my writing and creative partner. Help me create a clear, original, polished result for: ' },
  ];

  return (
    <main className="command-dashboard personal-home">
      <div className="personal-home-top">
        <div className="personal-home-status"><span className="personal-home-live" /> {signedIn ? 'ACCOUNT SYNC ON' : 'GUEST SESSION'}</div>
        <div className="personal-home-model">CURRENT MODEL · {modelName}</div>
      </div>

      <section className="personal-hero">
        <div className="personal-hero-orbit" aria-hidden="true"><span /><span /><span /></div>
        <div className="personal-hero-copy">
          <div className="personal-hero-eyebrow">{firstName ? `Welcome back, ${firstName}` : 'NAMELESSAI · BY NAMELESS LABS'}</div>
          <h1 className="personal-hero-lead">Think it through.<br /><em>Then make it real.</em></h1>
          <p className="personal-hero-subtitle">{APP_TAGLINE} Chat for quick answers, Agent for multi-step work that uses real tools. Start with a prompt or pick a workflow.</p>
        </div>
        <div className="personal-quick-prompts">
          {quick.map(item => <button key={item.label} onClick={() => onLaunch(item.prompt)}>
            <span className="personal-quick-copy"><b>{item.label}</b><small>{item.hint}</small></span><i>↗</i>
          </button>)}
        </div>
      </section>

      <section className="personal-work-row" aria-label="Workspace modes and tools">
        <button className="personal-work-card personal-work-agent" onClick={onAgent}>
          <span className="personal-work-icon">⌘</span><span><b>Agent workspace</b><small>Chat answers. Agent plans, uses tools, and verifies the result.</small></span><i>↗</i>
        </button>
        <button className="personal-work-card" onClick={onTools}>
          <span className="personal-work-icon">✳</span><span><b>Tool directory</b><small>Search research, productivity, file, and device tools</small></span><i>↗</i>
        </button>
      </section>

      <div className="personal-home-meta">
        <span>Model access and usage depend on your account tier.</span>
        <button type="button" onClick={onDevices}>Manage connected devices ↗</button>
        {onVoice && <button type="button" onClick={onVoice}>Start voice mode ↗</button>}
      </div>

      {recent.length > 0 && <section className="personal-recent">
        <div className="personal-recent-heading"><div><span>YOUR WORK</span><h2>Continue a conversation</h2></div><span className="personal-recent-count">{String(chats.length).padStart(2, '0')} CHATS</span></div>
        <div className="personal-recent-list">{recent.map(chat => <button key={chat.id} onClick={() => onSelectChat(chat.id)}><span className="personal-recent-dot" /><span>{chat.title || 'Untitled conversation'}</span><i>↗</i></button>)}</div>
      </section>}

      <div className="personal-home-footer"><span>NAMELESSAI</span><span>BUILT BY NAMELESS LABS</span></div>
    </main>
  );
}
