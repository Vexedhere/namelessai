'use client';

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { Preferences } from '@/lib/preferences';
import type { Profile } from '@/lib/useAuth';
import { Icon, type IconName } from './ds/Icon';
import { ModelPicker } from './ModelPicker';
import { PersonaButton } from './PersonaButton';
import { ThemeButton } from './ThemeButton';
import { Avatar } from './Avatar';

type Tab = 'assistant' | 'appearance' | 'chat' | 'account';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'assistant', label: 'Assistant', icon: 'sparkles' },
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'chat', label: 'Chat & code', icon: 'code' },
  { id: 'account', label: 'Account', icon: 'user' },
];

const LANGS: Record<string, string> = {
  'en-IN': 'English (India)', 'en-US': 'English (US)', 'en-GB': 'English (UK)', 'te-IN': 'Telugu',
  'hi-IN': 'Hindi', 'ta-IN': 'Tamil', 'kn-IN': 'Kannada', 'ml-IN': 'Malayalam',
};

function Row({ title, hint, children, stack }: { title: string; hint?: string; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={`ds-row ${stack ? 'is-stack' : ''}`}>
      <div className="ds-row-text"><b>{title}</b>{hint && <small>{hint}</small>}</div>
      <div className="ds-row-control">{children}</div>
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="ds-switch" onClick={() => onChange(!checked)} />;
}

function Choice<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="ds-segment" role="group">
      {options.map((o) => (
        <button type="button" key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function SettingsDialog({
  open,
  onClose,
  aiName,
  model,
  onModel,
  modelLocked,
  tier,
  persona,
  onPersona,
  voiceLang,
  onVoiceLang,
  preferences,
  setPreferences,
  profile,
  signedIn,
  sync,
  onEditIdentity,
  onSignIn,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  aiName: string | null;
  model: string;
  onModel: (id: string) => void;
  modelLocked: boolean;
  tier: 'FREE' | 'BASE' | 'PLUS' | 'PRO';
  persona: string;
  onPersona: (id: string) => void;
  voiceLang: string;
  onVoiceLang: (l: string) => void;
  preferences: Preferences;
  setPreferences: Dispatch<SetStateAction<Preferences>>;
  profile: Profile | null;
  signedIn: boolean;
  sync: 'off' | 'syncing' | 'synced' | 'error';
  onEditIdentity: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const [tab, setTab] = useState<Tab>('assistant');
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, onClose]);
  if (!open) return null;

  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setPreferences((v) => ({ ...v, [key]: value }));
  const syncText = { off: 'Not syncing', syncing: 'Syncing…', synced: 'Saved to your account', error: 'Sync failed' }[sync];

  return (
    <div className="ds-modal-wrap" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="ds-modal ds-settings" role="dialog" aria-modal="true" aria-labelledby="ds-settings-title">
        <div className="ds-modal-head">
          <div style={{ flex: 1 }}>
            <h2 id="ds-settings-title">Settings</h2>
            <p>{signedIn ? 'Preferences sync to your account.' : 'Guest preferences last for this tab. Sign in to keep them.'}</p>
          </div>
          <button type="button" className="ds-icon-btn" onClick={onClose} aria-label="Close settings"><Icon name="x" /></button>
        </div>

        <div className="ds-settings-layout">
          <nav className="ds-settings-nav" role="tablist" aria-label="Settings sections">
            {TABS.map((t) => (
              <button type="button" key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                <Icon name={t.icon} size={17} /> {t.label}
              </button>
            ))}
          </nav>

          <div className="ds-settings-panel ds-scroll" role="tabpanel">
            {tab === 'assistant' && (
              <>
                <h3>Assistant</h3>
                <p>Who you are talking to and how it behaves.</p>
                <Row title="Name and avatar" hint={aiName ? `Currently “${aiName}”` : 'Give your assistant a name'}>
                  <button type="button" className="ds-btn ds-btn-outline ds-btn-sm" onClick={onEditIdentity}>Customize</button>
                </Row>
                <Row title="Default model" hint="Used for new chats">
                  <ModelPicker value={model} onChange={onModel} disabled={modelLocked} tier={tier} placement="down" />
                </Row>
                <Row title="Personality" hint="How your assistant responds">
                  <PersonaButton value={persona} onChange={onPersona} disabled={modelLocked} />
                </Row>
                <Row title="Voice language" hint="Speech recognition and voice output">
                  <select className="ds-select" style={{ width: 200 }} value={voiceLang} onChange={(e) => onVoiceLang(e.target.value)} aria-label="Voice language">
                    {Object.entries(LANGS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </Row>
                <Row title="Custom instructions" hint="Standing preferences applied to every chat" stack>
                  <textarea className="ds-textarea ds-scroll" rows={4} maxLength={1500} value={preferences.customInstructions} onChange={(e) => set('customInstructions', e.target.value)} placeholder="e.g. I'm a backend developer. Be concise, prefer TypeScript, and show code before explanation." aria-label="Custom instructions" />
                  <div className="ds-count">{preferences.customInstructions.length} / 1500 · {signedIn ? 'saved to your account' : 'kept for this tab only'}</div>
                </Row>
              </>
            )}

            {tab === 'appearance' && (
              <>
                <h3>Appearance</h3>
                <p>Make the workspace comfortable for long sessions.</p>
                <Row title="Theme" hint="Dark and light themes, switch instantly"><ThemeButton /></Row>
                <Row title="Density" hint="Spacing between messages">
                  <Choice value={preferences.density} onChange={(v) => set('density', v)} options={[{ id: 'comfortable', label: 'Comfortable' }, { id: 'compact', label: 'Compact' }]} />
                </Row>
                <Row title="Text size" hint="Reading comfort">
                  <Choice value={preferences.textSize} onChange={(v) => set('textSize', v)} options={[{ id: 'small', label: 'Small' }, { id: 'normal', label: 'Normal' }, { id: 'large', label: 'Large' }]} />
                </Row>
                <Row title="Chat width" hint="More room for code and long answers">
                  <Choice value={preferences.contentWidth} onChange={(v) => set('contentWidth', v)} options={[{ id: 'standard', label: 'Standard' }, { id: 'wide', label: 'Wide' }, { id: 'full', label: 'Full' }]} />
                </Row>
                <Row title="Motion" hint="Transitions and entrance animations"><Switch label="Motion effects" checked={preferences.animations} onChange={(v) => set('animations', v)} /></Row>
              </>
            )}

            {tab === 'chat' && (
              <>
                <h3>Chat &amp; code</h3>
                <p>Composer and code block behaviour.</p>
                <Row title="Send with Enter" hint="Use Shift + Enter for a new line"><Switch label="Send with Enter" checked={preferences.enterToSend} onChange={(v) => set('enterToSend', v)} /></Row>
                <Row title="Wrap long code lines" hint="Keep code inside the message width"><Switch label="Wrap long code lines" checked={preferences.codeWrap} onChange={(v) => set('codeWrap', v)} /></Row>
                <Row title="Developer workspace" hint="Prioritize code tools and build actions"><Switch label="Developer workspace" checked={preferences.developerMode} onChange={(v) => set('developerMode', v)} /></Row>
                <Row title="Helpful tips" hint="Show shortcuts and workflow hints"><Switch label="Helpful tips" checked={preferences.showTips} onChange={(v) => set('showTips', v)} /></Row>
              </>
            )}

            {tab === 'account' && (
              <>
                <h3>Account</h3>
                <p>Plan and sync status. Limits are enforced by the server.</p>
                {profile ? (
                  <>
                    <Row title={profile.name} hint={profile.email || undefined}>
                      <Avatar name={profile.name} src={profile.avatar} size={40} />
                    </Row>
                    <Row title="Plan" hint="Shown for reference"><span className="ds-badge">{tier}</span></Row>
                    <Row title="Sync" hint="Chats and preferences"><span style={{ fontSize: 13, color: 'var(--ds-text-2)' }}>{syncText}</span></Row>
                    <Row title="Sign out" hint="You can sign back in at any time">
                      <button type="button" className="ds-btn ds-btn-outline ds-btn-sm" onClick={() => { onClose(); onSignOut(); }}><Icon name="logout" size={15} /> Sign out</button>
                    </Row>
                  </>
                ) : (
                  <Row title="You are using a guest session" hint="Chats and settings disappear when you close this page">
                    <button type="button" className="ds-btn ds-btn-primary ds-btn-sm" onClick={() => { onClose(); onSignIn(); }}>Sign in</button>
                  </Row>
                )}
              </>
            )}
          </div>
        </div>

        <div className="ds-modal-foot">
          <button type="button" className="ds-btn ds-btn-primary" onClick={onClose}>Done</button>
        </div>
      </section>
    </div>
  );
}
