'use client';

import { memo, useState } from 'react';
import type { Message } from '@/lib/types';
import { getModel } from '@/lib/models';
import { AlertIcon, CheckIcon, CopyIcon, RefreshIcon } from './Icons';
import { Markdown } from './Markdown';
import { ModelOrb } from './ModelPicker';
import { ToolChips } from './ToolChips';

function MessageViewImpl({
  message,
  streaming,
  canRegenerate,
  onRegenerate,
  onEdit,
  canEdit = false,
  continuation = false,
  assistantName,
}: {
  message: Message;
  streaming: boolean;
  canRegenerate: boolean;
  onRegenerate: () => void;
  /** re-run the conversation from an edited version of this user message */
  onEdit?: (id: string, text: string) => void;
  canEdit?: boolean;
  /** previous message was also the assistant's (tool step): hide the avatar + name */
  continuation?: boolean;
  assistantName?: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  if (message.role === 'user') {
    // agent turns are wrapped in a long instruction preamble; only plain messages are editable
    const editable = !!onEdit && canEdit && !message.content.startsWith('GODMODE');
    if (editing) {
      return (
        <div className="animate-rise flex justify-end">
          <div className="w-full max-w-[85%] rounded-[22px] border border-violet-300/30 bg-violet-400/[0.06] p-3">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
              rows={Math.min(8, Math.max(2, draft.split('\n').length))}
              aria-label="Edit message"
              className="w-full resize-none bg-transparent px-2 py-1 text-[15px] leading-relaxed text-zinc-100 outline-none"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditing(false);
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && draft.trim()) {
                  setEditing(false);
                  onEdit?.(message.id, draft);
                }
              }}
            />
            <div className="mt-2 flex justify-end gap-2">
              <button onClick={() => setEditing(false)} className="rounded-xl px-3 py-1.5 text-xs text-zinc-400 transition hover:bg-white/10 hover:text-white">Cancel</button>
              <button
                disabled={!draft.trim()}
                onClick={() => { setEditing(false); onEdit?.(message.id, draft); }}
                className="rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:opacity-50"
              >
                Save &amp; resend
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="animate-rise group flex items-start justify-end gap-2">
        {editable && (
          <button
            onClick={() => { setDraft(message.content); setEditing(true); }}
            aria-label="Edit message"
            title="Edit and resend"
            className="mt-2 rounded-lg px-2 py-1 text-xs text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-white focus:opacity-100 group-hover:opacity-100"
          >
            Edit
          </button>
        )}
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[22px] rounded-br-md border border-violet-300/20 bg-violet-400/[0.09] px-5 py-3.5 text-[15px] leading-relaxed text-zinc-100 shadow-lg shadow-black/10">
          {message.content}
        </div>
      </div>
    );
  }

  const model = getModel(message.model ?? '');
  const hasTools = !!message.toolCalls?.length;
  const waiting = streaming && !message.content && !message.error && !hasTools;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className={`animate-rise flex gap-3.5 ${continuation ? '-mt-5' : ''}`}>
      <div className="w-7 shrink-0 pt-1">{!continuation && <ModelOrb model={model} size={28} />}</div>
      <div className="min-w-0 flex-1">
        {!continuation && <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">{assistantName || model.name}</p>}

        {waiting && (
          <div className="flex items-center gap-1.5 py-3" aria-label="Thinking">
            <span className="dot" />
            <span className="dot [animation-delay:150ms]" />
            <span className="dot [animation-delay:300ms]" />
          </div>
        )}

        {message.content && (
          <div className={`text-[15px] leading-7 text-zinc-200 ${streaming ? 'streaming' : ''}`}>
            <Markdown text={message.content} />
          </div>
        )}

        {hasTools && <ToolChips calls={message.toolCalls!} />}

        {message.error && (
          <div className="mt-2 flex items-start gap-2.5 rounded-2xl border border-red-400/25 bg-red-500/[0.08] px-4 py-3 text-sm text-red-200">
            <AlertIcon className="mt-0.5 shrink-0" width={16} height={16} />
            <span>{message.error}</span>
          </div>
        )}

        {!streaming && (message.content || message.error) && !(hasTools && !message.content) && (
          <div className="mt-2 flex items-center gap-1 text-zinc-500">
            {message.content && (
              <button onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition hover:bg-white/10 hover:text-white">
                {copied ? <CheckIcon width={14} height={14} /> : <CopyIcon width={14} height={14} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
            {canRegenerate && (
              <button onClick={onRegenerate} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition hover:bg-white/10 hover:text-white">
                <RefreshIcon width={14} height={14} /> Retry
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const MessageView = memo(MessageViewImpl);
