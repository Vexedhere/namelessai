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

const workflows = [
  { number: '01', title: 'Write & create', detail: 'Shape an idea into something clear.', prompt: 'Help me develop this idea into a polished result: ' },
  { number: '02', title: 'Code & debug', detail: 'Build, understand, or fix software.', prompt: 'Help me code and debug this. Ask for the relevant code or errors if needed.' },
  { number: '03', title: 'Research', detail: 'Explore a topic and weigh the evidence.', prompt: 'Research this topic thoroughly, compare reliable sources, and cite evidence: ' },
  { number: '04', title: 'Understand files', detail: 'Extract the signal from your documents.', prompt: 'Analyse the files I attach. Extract key information, compare data, and explain the findings.' },
];

export function CommandDashboard({ chats, modelName, signedIn, userName, onLaunch, onAgent, onTools, onDevices, onVoice, onSelectChat }: Props) {
  const firstName = userName?.trim().split(/\s+/)[0];
  const recent = useMemo(() => [...chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4), [chats]);

  return (
    <main className="command-dashboard studio-home">
      <div className="studio-home-meta">
        <span className="studio-overline"><i /> YOUR WORKSPACE</span>
        <span className="studio-meta-right">{signedIn ? 'SYNCED ACCOUNT' : 'GUEST SESSION'} <span /> {modelName}</span>
      </div>

      <section className="studio-welcome">
        <div className="studio-welcome-copy">
          <p className="studio-greeting">{firstName ? `Good to have you back, ${firstName}.` : 'A clearer space to think.'}</p>
          <h1>Make room for<br /><em>better thinking.</em></h1>
          <p className="studio-description">{APP_TAGLINE} Bring a question, a rough idea, a file, or a task that needs doing. Start wherever you are.</p>
          <div className="studio-primary-actions">
            <button type="button" onClick={() => document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.focus()} className="studio-primary-action">Start a conversation <span>↗</span></button>
            <button type="button" onClick={onAgent} className="studio-secondary-action">Open Agent <span>↗</span></button>
          </div>
        </div>
        <div className="studio-index-card" aria-label="Workspace overview">
          <div className="studio-index-top"><span>NL / WORKSPACE</span><span>EST. FOR IDEAS</span></div>
          <div className="studio-index-rule" />
          <div className="studio-index-number">{String(chats.length).padStart(2, '0')}</div>
          <div className="studio-index-label">CONVERSATIONS</div>
          <div className="studio-index-bottom"><span>CHAT</span><span>AGENT</span><span>BUILD</span></div>
        </div>
      </section>

      <section className="studio-workflows">
        <div className="studio-section-heading"><div><span>CHOOSE A STARTING POINT</span><h2>What are we working on?</h2></div><p>Pick a direction. You can change course at any time.</p></div>
        <div className="studio-workflow-grid">
          {workflows.map((item) => (
            <button type="button" key={item.number} onClick={() => onLaunch(item.prompt)} className="studio-workflow">
              <span className="studio-workflow-number">{item.number}</span>
              <span className="studio-workflow-arrow">↗</span>
              <b>{item.title}</b><small>{item.detail}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="studio-tools-row">
        <button type="button" onClick={onTools}><span className="studio-tool-symbol">⌘</span><span><b>Explore tools</b><small>See what NamelessAI can work with</small></span><i>↗</i></button>
        {onVoice && <button type="button" onClick={onVoice}><span className="studio-tool-symbol">◖</span><span><b>Talk it through</b><small>Start a voice conversation</small></span><i>↗</i></button>}
        <button type="button" onClick={onDevices}><span className="studio-tool-symbol">▤</span><span><b>Connected devices</b><small>Manage your workspace devices</small></span><i>↗</i></button>
      </section>

      {recent.length > 0 && (
        <section className="studio-recent">
          <div className="studio-section-heading studio-recent-heading"><div><span>PICK UP WHERE YOU LEFT OFF</span><h2>Recent conversations</h2></div><span className="studio-recent-total">{String(chats.length).padStart(2, '0')} TOTAL</span></div>
          <div className="studio-recent-list">{recent.map((chat, index) => (
            <button type="button" key={chat.id} onClick={() => onSelectChat(chat.id)}>
              <span className="studio-recent-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="studio-recent-title">{chat.title || 'Untitled conversation'}</span>
              <span className="studio-recent-model">{chat.model}</span>
              <span className="studio-recent-open">↗</span>
            </button>
          ))}</div>
        </section>
      )}
      <footer className="studio-home-footer"><span>NAMELESSAI</span><span>BY NAMELESS LABS</span><span>THOUGHTFULLY BUILT.</span></footer>
    </main>
  );
}
