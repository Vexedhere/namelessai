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
        <div className="animate-rise flex justify-end">
          <div className="w-full max-w-[85%] rounded-[22px] border border-cyan-400/40 bg-white/[0.04] p-3">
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
              className="scroll-thin w-full resize-none bg-transparent px-2 py-1 text-[15px] leading-relaxed text-white outline-none"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <span className="mr-auto pl-2 text-[11px] text-zinc-500">Replies after this message will be replaced · Ctrl/⌘ Enter to send</span>
              <button onClick={() => setEditing(false)} className="rounded-xl px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/10">Cancel</button>
              <button onClick={save} disabled={!draft.trim()} className="rounded-xl bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-40">Save &amp; send</button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="animate-rise group flex flex-col items-end gap-1">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[22px] rounded-br-md border border-cyan-400/20 bg-cyan-400/[0.09] px-5 py-3.5 text-[15px] leading-relaxed text-zinc-100 shadow-lg shadow-black/10">
          {message.content}
        </div>
        {editable && (
          <button
            onClick={() => {
              setDraft(message.content);
              setEditing(true);
            }}
            className="rounded-lg px-2 py-1 text-xs text-zinc-500 opacity-70 transition hover:bg-white/10 hover:text-white focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
          >
            Edit
          </button>
        )}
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
