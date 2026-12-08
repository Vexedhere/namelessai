'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './ds/Icon';
import { ModelPicker } from './ModelPicker';
import { onStoreHydrate, storeGet, storeSet } from '@/lib/store';

const SAVED_KEY = 'savedPrompts';
const MAX_SAVED = 20;
const loadSaved = (): string[] => {
  const raw = storeGet<unknown>(SAVED_KEY, []);
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED) : [];
};

export function Composer({
  loading,
  placeholder,
  onSend,
  onStop,
  onVoice,
  voiceActive = false,
  onHandsFree,
  handsFree = false,
  model,
  onModelChange,
  tier = 'FREE',
  poolRemaining,
  poolLimit,
  enterToSend = true,
  prefill,
  variant = 'dock',
  onPrefillConsumed,
}: {
  loading: boolean;
  placeholder: string;
  onSend: (text: string, files?: File[]) => void;
  onStop: () => void;
  /** start hands-free voice mode (hidden when omitted) */
  onVoice?: () => void;
  voiceActive?: boolean;
  /** toggle always-listening mode (hidden when omitted) */
  onHandsFree?: () => void;
  handsFree?: boolean;
  model?: string;
  onModelChange?: (id: string) => void;
  tier?: 'FREE' | 'BASE' | 'PLUS' | 'PRO';
  poolRemaining?: number;
  poolLimit?: number;
  enterToSend?: boolean;
  /** put this text in the box and focus it; a new `n` re-applies even if the text is the same */
  prefill?: { text: string; n: number } | null;
  /** 'hero' is the large centred box on the home screen; 'dock' sits under the conversation */
  variant?: 'hero' | 'dock';
  /** called once the prefill has been applied so the parent can clear it */
  onPrefillConsumed?: () => void;
}) {
  const [value, setValue] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [enhanced, setEnhanced] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Saved prompts live in the account-synced store (guests: memory only, gone on refresh).
  const [saved, setSaved] = useState<string[]>([]);
  const [savedOpen, setSavedOpen] = useState(false);
  useEffect(() => {
    setSaved(loadSaved());
    const off = onStoreHydrate(() => setSaved(loadSaved()));
    return () => {
      off();
    };
  }, []);
  const persistSaved = (next: string[]) => {
    setSaved(next);
    storeSet(SAVED_KEY, next);
  };
  const commands = [
    { command: '/research', label: 'Deep research', hint: 'Investigate a topic and compare sources', prefix: 'Research this thoroughly, compare reliable sources, cite evidence, and distinguish facts from uncertainty.\n\n' },
    { command: '/plan', label: 'Create a plan', hint: 'Turn the request into actionable steps', prefix: 'Create a practical step-by-step plan with milestones, dependencies, and a definition of done.\n\n' },
    { command: '/code', label: 'Code assistant', hint: 'Implement and review code', prefix: 'Act as a senior software engineer. Explain assumptions, write maintainable code, and include edge cases and tests.\n\n' },
    { command: '/write', label: 'Creative writing', hint: 'Draft, rewrite and brainstorm', prefix: 'Act as a thoughtful writing partner. Match the tone I ask for, keep it natural and specific, and offer one alternative angle.\n\n' },
    { command: '/explain', label: 'Explain simply', hint: 'Clear explanation with examples', prefix: 'Explain this from first principles using a concrete example and a short recap.\n\n' },
    { command: '/summarize', label: 'Summarize', hint: 'Extract key points and decisions', prefix: 'Summarize into key points, decisions, risks, and next actions.\n\n' },
  ];
  const fileRef = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  useEffect(() => {
    if (!prefill) return;
    setValue(prefill.text);
    setCommandsOpen(false);
    const el = ref.current;
    if (el) {
      el.focus();
      const end = prefill.text.length;
      requestAnimationFrame(() => el.setSelectionRange(end, end));
    }
    onPrefillConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const submit = () => {
    let text = value.trim();
    if ((!text && files.length === 0) || loading) return;
    const command = commands.find((item) => text.startsWith(item.command));
    if (command) text = command.prefix + text.slice(command.command.length).trim();
    if (enhanced && text) text = `Please handle this request by identifying the desired outcome, stating assumptions, and delivering an accurate, structured result with practical next steps.\n\nREQUEST:\n${text}`;
    onSend(text || 'Please read and analyse the attached file(s).', files);
    setValue('');
    setFiles([]);
    setEnhanced(false);
    setCommandsOpen(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const addFiles = (list: FileList | File[] | null) => setFiles((old) => [...old, ...Array.from(list ?? [])].slice(0, 5));
  const empty = !value.trim() && files.length === 0;

  return (
    <div
      className={`ds-composer ${variant === 'hero' ? 'is-hero' : ''} ${dragging ? 'is-dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
    >
      <input ref={fileRef} type="file" multiple accept=".pdf,.docx,.xlsx,.xls,.pptx,.zip,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.txt,.md,.csv,.json,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.go,.rs,.sql,.yaml,.yml,.toml,.log,.sh,.env,.ini,.conf,.graphql,.gql,.vue,.svelte" style={{ display: 'none' }} aria-label="Attach files" onChange={(e) => addFiles(e.target.files)} />

      {commandsOpen && (
        <div className="ds-slash" role="listbox" aria-label="Slash commands">
          {commands.map((item) => (
            <button type="button" key={item.command} onClick={() => { setValue(`${item.command} `); setCommandsOpen(false); ref.current?.focus(); }}>
              <b>{item.command}</b><span>{item.label}</span><small>{item.hint}</small>
            </button>
          ))}
        </div>
      )}

      <div className="ds-composer-box">
        {dragging && <div className="ds-drop">Drop files to attach them</div>}
        {files.length > 0 && (
          <div className="ds-attachments">
            {files.map((file, i) => (
              <span key={`${file.name}-${i}`} className="ds-file">
                <Icon name="fileText" size={15} />
                <span title={file.name}>{file.name}</span>
                <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((old) => old.filter((_, n) => n !== i))}><Icon name="x" size={14} /></button>
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={ref}
          rows={1}
          value={value}
          autoFocus
          onChange={(e) => { setValue(e.target.value); setCommandsOpen(e.target.value === '/' || (e.target.value.startsWith('/') && !e.target.value.includes(' '))); }}
          onKeyDown={(e) => {
            if (enterToSend && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label="Message"
          className="ds-composer-input ds-scroll"
        />

        <div className="ds-composer-bar">
          <button type="button" className="ds-icon-btn" onClick={() => fileRef.current?.click()} disabled={loading || files.length >= 5} aria-label="Attach files" title="Attach up to 5 files (PDF, Word, Excel, PowerPoint, ZIP, images, text and code)">
            <Icon name="paperclip" />
          </button>

          <div style={{ position: 'relative' }}>
            <button type="button" className="ds-icon-btn" onClick={() => setSavedOpen((v) => !v)} aria-haspopup="menu" aria-expanded={savedOpen} aria-label="Saved prompts" title="Saved prompts">
              <Icon name="bookmark" />
            </button>
            {savedOpen && (
              <>
                <div className="ds-backdrop" onClick={() => setSavedOpen(false)} />
                <div role="menu" className="ds-menu" style={{ bottom: 'calc(100% + 8px)', left: 0, width: 'min(88vw, 340px)' }}>
                  <p className="ds-menu-label">Saved prompts</p>
                  <ul className="ds-scroll" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 240 }}>
                    {saved.length === 0 && <li className="ds-side-empty">Nothing saved yet. Type a prompt, then save it here.</li>}
                    {saved.map((p, i) => (
                      <li key={`${i}-${p.slice(0, 12)}`} style={{ display: 'flex', alignItems: 'center' }}>
                        <button type="button" role="menuitem" className="ds-menu-item" style={{ flex: 1, minWidth: 0 }} onClick={() => { setValue(p); setSavedOpen(false); ref.current?.focus(); }} title={p}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p}</span>
                        </button>
                        <button type="button" className="ds-icon-btn" aria-label="Delete saved prompt" onClick={() => persistSaved(saved.filter((_, n) => n !== i))}><Icon name="x" size={15} /></button>
                      </li>
                    ))}
                  </ul>
                  <div className="ds-menu-sep" />
                  <button type="button" className="ds-btn ds-btn-soft ds-btn-block" disabled={!value.trim() || saved.length >= MAX_SAVED || saved.includes(value.trim())} onClick={() => persistSaved([...saved, value.trim().slice(0, 2000)])}>
                    {saved.length >= MAX_SAVED ? `Limit of ${MAX_SAVED} reached` : 'Save current text'}
                  </button>
                </div>
              </>
            )}
          </div>

          {!loading && (
            <button type="button" className="ds-chip" onClick={() => setEnhanced((v) => !v)} aria-pressed={enhanced} title="Structure your prompt before sending">
              <Icon name="sparkles" size={15} /> <span className="ds-hide-sm">{enhanced ? 'Enhanced' : 'Enhance'}</span>
            </button>
          )}

          <span className="ds-grow" />

          {typeof poolRemaining === 'number' && (
            <span className={`ds-pool ${poolRemaining <= 1 ? 'is-low' : ''}`}>{poolRemaining} / {poolLimit ?? 5} left · 3h pool</span>
          )}
          {model && onModelChange && <ModelPicker value={model} onChange={onModelChange} disabled={loading} tier={tier} />}

          {!loading && onHandsFree && !value.trim() && (
            <button type="button" className="ds-icon-btn" onClick={onHandsFree} aria-pressed={handsFree} aria-label={handsFree ? 'Turn off always-listening' : 'Turn on always-listening'} title={handsFree ? 'Always listening is on. Click to turn it off.' : 'Always listening: just say “Hey <name>”, no tapping'}>
              <Icon name="headphones" />
            </button>
          )}
          {!loading && onVoice && !value.trim() && (
            <button type="button" className="ds-icon-btn" onClick={onVoice} aria-pressed={voiceActive} aria-label={voiceActive ? 'Voice mode is on' : 'Start voice mode'} title="Talk to NamelessAI">
              <Icon name="mic" />
            </button>
          )}
          {loading ? (
            <button type="button" className="ds-send is-stop" onClick={onStop} aria-label="Stop generating"><Icon name="stop" size={18} /></button>
          ) : (
            <button type="button" className="ds-send" onClick={submit} disabled={empty} aria-label="Send message"><Icon name="arrowUp" size={19} strokeWidth={2.2} /></button>
          )}
        </div>
      </div>

      <p className="ds-composer-hint">
        Enter to send · Shift + Enter for a new line · <button type="button" onClick={() => { setValue('/'); setCommandsOpen(true); ref.current?.focus(); }}>/ for commands</button> · AI can make mistakes
      </p>
    </div>
  );
}
