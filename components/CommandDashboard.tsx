'use client';

import { useMemo } from 'react';
import type { Chat } from '@/lib/types';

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

const actions = [
  { icon: '✳', title: 'Write & create', detail: 'Turn a thought into something great.', prompt: 'Help me develop this idea into a polished result: ' },
  { icon: '⌘', title: 'Code & build', detail: 'Create, understand, or debug software.', prompt: 'Help me code and debug this. Ask for the relevant code or errors if needed.' },
  { icon: '⌕', title: 'Deep research', detail: 'Explore a topic and compare evidence.', prompt: 'Research this topic thoroughly, compare reliable sources, and cite evidence: ' },
  { icon: '▤', title: 'Read documents', detail: 'Find the important details in my files.', prompt: 'Analyse the files I attach. Extract key information, compare data, and explain the findings.' },
];

export function CommandDashboard(props: Props) {
  const { chats, userName, onLaunch, onAgent, onTools, onDevices, onVoice, onSelectChat } = props;
  const firstName = userName?.trim().split(/\s+/)[0];
  const recent = useMemo(() => [...chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3), [chats]);

  return (
    <main className="nova-home">
      <section className="nova-hero">
        <div className="nova-orb" aria-hidden="true"><span /><i /><b /></div>
        <div className="nova-hero-copy">
          <p className="nova-eyebrow"><span /> YOUR AI WORKSPACE</p>
          <p className="nova-greeting">{firstName ? 'Welcome back, ' + firstName : 'Welcome to NamelessAI'}</p>
          <h1>Where ideas<br /><em>become real.</em></h1>
          <p className="nova-subtitle">Think clearly. Create boldly. Get things done.</p>
          <div className="nova-hero-actions">
            <button type="button" className="nova-agent-cta" onClick={onAgent}><span>✧</span> Launch Agent <i>↗</i></button>
            <button type="button" className="nova-tools-cta" onClick={onTools}>Explore capabilities <span>→</span></button>
          </div>
        </div>
        <div className="nova-hero-index" aria-hidden="true"><span>NL / INTELLIGENCE SYSTEM</span><b>01</b><i>READY WHEN YOU ARE</i></div>
      </section>

      <section className="nova-start">
        <div className="nova-section-title"><div><span>START WITH AN INTENTION</span><h2>What would you like to do?</h2></div><small>Choose a path, or just start typing below.</small></div>
        <div className="nova-action-grid">
          {actions.map((item, index) => (
            <button type="button" key={item.title} onClick={() => onLaunch(item.prompt)} className="nova-action">
              <span className="nova-action-icon">{item.icon}</span><span className="nova-action-number">0{index + 1}</span>
              <b>{item.title}</b><small>{item.detail}</small><i>↗</i>
            </button>
          ))}
        </div>
      </section>

      <section className="nova-utility-row">
        <button type="button" onClick={onTools}><span>⌘</span><b>Tool directory</b><i>↗</i></button>
        {onVoice && <button type="button" onClick={onVoice}><span>◖</span><b>Voice conversation</b><i>↗</i></button>}
        <button type="button" onClick={onDevices}><span>▤</span><b>Connected devices</b><i>↗</i></button>
      </section>

      {recent.length > 0 && <section className="nova-recent">
        <div className="nova-section-title"><div><span>CONTINUE YOUR FLOW</span><h2>Recent conversations</h2></div><small>{chats.length} saved</small></div>
        <div className="nova-recent-list">{recent.map((chat) => <button type="button" key={chat.id} onClick={() => onSelectChat(chat.id)}><span className="nova-recent-mark">◌</span><b>{chat.title || 'Untitled conversation'}</b><small>{chat.model}</small><i>↗</i></button>)}</div>
      </section>}
    </main>
  );
}
