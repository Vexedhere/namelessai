'use client';

import { memo, useState } from 'react';
import type { Message } from '@/lib/types';
import { getModel } from '@/lib/models';
import { Icon } from './ds/Icon';
import { Markdown } from './Markdown';
import { ModelOrb } from './ModelPicker';
import { ToolChips } from './ToolChips';

function MessageViewImpl({
  message,
  streaming,
  canRegenerate,
  onRegenerate,
  onEdit,
  continuation = false,
  assistantName,
}: {
  message: Message;
  streaming: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
  /** present when this user message may be edited (not while a reply is generating) */
  onEdit?: (id: string, text: string) => void;
  /** previous message was also the assistant's (tool step): hide the avatar + name */
  continuation?: boolean;
  assistantName?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  if (message.role === 'user') {
    // Agent-mode turns store a long instruction wrapper in `content`; those are not editable here.
    const editable = !!onEdit && !message.content.startsWith('GODMODE');
    if (editing) {
      const save = () => {
        const t = draft.trim();
        if (!t) return;
        setEditing(false);
        onEdit?.(message.id, t);
      };
      return (
        <div className="ds-msg-user">
          <div className="ds-edit">
            <textarea
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditing(false);
                else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  save();
                }
              }}
              rows={Math.min(10, Math.max(2, draft.split('\n').length))}
              aria-label="Edit your message"
            />
            <div className="ds-edit-bar">
              <small>Replies after this message are replaced · Ctrl/⌘ Enter to send</small>
              <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={() => setEditing(false)}>Cancel</button>
              <button type="button" className="ds-btn ds-btn-primary ds-btn-sm" onClick={save} disabled={!draft.trim()}>Save &amp; send</button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="ds-msg-user">
        <div className="ds-bubble">{message.content}</div>
        {editable && (
          <div className="ds-actions">
            <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={() => { setDraft(message.content); setEditing(true); }}>
              <Icon name="pencil" size={14} /> Edit
            </button>
            <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={copy}>
              <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>
    );
  }

  const model = getModel(message.model ?? '');
  const hasTools = !!message.toolCalls?.length;
  const waiting = streaming && !message.content && !message.error && !hasTools;
  const showActions = !streaming && (message.content || message.error) && !(hasTools && !message.content);

  return (
    <div className={`ds-msg-ai ${continuation ? 'is-cont' : ''}`}>
      <div className="ds-msg-gutter">{!continuation && <ModelOrb model={model} size={28} />}</div>
      <div className="ds-msg-main">
        {!continuation && <div className="ds-msg-name">{assistantName || model.name}{assistantName && <small>{model.name}</small>}</div>}

        {waiting && (
          <div className="ds-thinking" role="status" aria-label="Thinking">
            <i /><i /><i />
          </div>
        )}

        {message.content && (
          <div className={`ds-prose ${streaming ? 'is-streaming' : ''}`}>
            <Markdown text={message.content} />
          </div>
        )}

        {hasTools && <ToolChips calls={message.toolCalls!} />}

        {message.error && (
          <div className="ds-error" role="alert">
            <Icon name="alert" size={18} />
            <div>
              <b>Something went wrong</b>
              {message.error}
              {canRegenerate && (
                <div>
                  <button type="button" className="ds-btn ds-btn-outline ds-btn-sm" onClick={onRegenerate}>
                    <Icon name="refresh" size={14} /> Try again
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {showActions && !message.error && (
          <div className="ds-actions">
            {message.content && (
              <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={copy}>
                <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy'}
              </button>
            )}
            {canRegenerate && (
              <button type="button" className="ds-btn ds-btn-ghost ds-btn-sm" onClick={onRegenerate}>
                <Icon name="refresh" size={14} /> Retry
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const MessageView = memo(MessageViewImpl);
